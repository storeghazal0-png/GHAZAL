'use server';

import { prisma } from '@/lib/db';
import { requireAdmin, checkSessionAuth } from '@/lib/dal';
import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';

export interface InventoryItemCalculation {
  id: string;
  productId: string | null;
  variantId: string | null;
  productNameSnapshot: string;
  barcodeSnapshot: string | null;
  categorySnapshot: string | null;
  variantSnapshot: string | null;
  imageUrlSnapshot: string | null;
  costPrice: number;
  salePrice: number;
  validQuantity: number;
  expiredQuantity: number;
  damagedQuantity: number;
  nearExpiryQuantity: number;
  expiryDate: string | null;
  batchDetails: string | null;
  notes: string | null;
  
  // Computed values
  totalQuantity: number;
  totalCost: number;
  validCost: number;
  expiredLoss: number;
  damagedLoss: number;
  totalLoss: number;
  expectedSalesValue: number;
  grossPotentialProfit: number;
  profitAfterLosses: number;
  hasCostPrice: boolean;
}

export interface InventoryCountSummary {
  distinctProductsCount: number;
  totalQuantity: number;
  totalValidQuantity: number;
  totalExpiredQuantity: number;
  totalDamagedQuantity: number;
  totalNearExpiryQuantity: number;
  totalCostValue: number;
  validCostValue: number;
  totalLossesValue: number;
  expectedSalesValue: number;
  grossPotentialProfit: number;
  profitAfterLosses: number;
  missingCostCount: number;
}

function calculateItemFinancials(item: any): InventoryItemCalculation {
  const cost = item.costPriceSnapshot instanceof Prisma.Decimal 
    ? item.costPriceSnapshot.toNumber() 
    : Number(item.costPriceSnapshot || 0);
  const sale = item.salePriceSnapshot instanceof Prisma.Decimal 
    ? item.salePriceSnapshot.toNumber() 
    : Number(item.salePriceSnapshot || 0);
  
  const valid = Math.max(0, Number(item.validQuantity || 0));
  const expired = Math.max(0, Number(item.expiredQuantity || 0));
  const damaged = Math.max(0, Number(item.damagedQuantity || 0));
  const nearExpiry = Math.max(0, Number(item.nearExpiryQuantity || 0));
  
  const totalQty = valid + expired + damaged;
  const totalCost = Number((totalQty * cost).toFixed(3));
  const validCost = Number((valid * cost).toFixed(3));
  const expiredLoss = Number((expired * cost).toFixed(3));
  const damagedLoss = Number((damaged * cost).toFixed(3));
  const totalLoss = Number((expiredLoss + damagedLoss).toFixed(3));
  
  const expectedSalesValue = Number((valid * sale).toFixed(3));
  const grossPotentialProfit = Number((expectedSalesValue - validCost).toFixed(3));
  const profitAfterLosses = Number((grossPotentialProfit - totalLoss).toFixed(3));

  return {
    id: item.id,
    productId: item.productId,
    variantId: item.variantId,
    productNameSnapshot: item.productNameSnapshot,
    barcodeSnapshot: item.barcodeSnapshot,
    categorySnapshot: item.categorySnapshot,
    variantSnapshot: item.variantSnapshot,
    imageUrlSnapshot: item.imageUrlSnapshot,
    costPrice: cost,
    salePrice: sale,
    validQuantity: valid,
    expiredQuantity: expired,
    damagedQuantity: damaged,
    nearExpiryQuantity: nearExpiry,
    expiryDate: item.expiryDate ? new Date(item.expiryDate).toISOString() : null,
    batchDetails: item.batchDetails,
    notes: item.notes,
    totalQuantity: totalQty,
    totalCost,
    validCost,
    expiredLoss,
    damagedLoss,
    totalLoss,
    expectedSalesValue,
    grossPotentialProfit,
    profitAfterLosses,
    hasCostPrice: cost > 0,
  };
}

function computeSummary(items: InventoryItemCalculation[]): InventoryCountSummary {
  let totalQty = 0;
  let totalValid = 0;
  let totalExpired = 0;
  let totalDamaged = 0;
  let totalNearExpiry = 0;
  let totalCostVal = 0;
  let validCostVal = 0;
  let totalLossVal = 0;
  let expectedSalesVal = 0;
  let grossProfitVal = 0;
  let netProfitVal = 0;
  let missingCost = 0;

  for (const it of items) {
    totalQty += it.totalQuantity;
    totalValid += it.validQuantity;
    totalExpired += it.expiredQuantity;
    totalDamaged += it.damagedQuantity;
    totalNearExpiry += it.nearExpiryQuantity;
    totalCostVal += it.totalCost;
    validCostVal += it.validCost;
    totalLossVal += it.totalLoss;
    expectedSalesVal += it.expectedSalesValue;
    grossProfitVal += it.grossPotentialProfit;
    netProfitVal += it.profitAfterLosses;
    if (!it.hasCostPrice) missingCost += 1;
  }

  return {
    distinctProductsCount: items.length,
    totalQuantity: totalQty,
    totalValidQuantity: totalValid,
    totalExpiredQuantity: totalExpired,
    totalDamagedQuantity: totalDamaged,
    totalNearExpiryQuantity: totalNearExpiry,
    totalCostValue: Number(totalCostVal.toFixed(3)),
    validCostValue: Number(validCostVal.toFixed(3)),
    totalLossesValue: Number(totalLossVal.toFixed(3)),
    expectedSalesValue: Number(expectedSalesVal.toFixed(3)),
    grossPotentialProfit: Number(grossProfitVal.toFixed(3)),
    profitAfterLosses: Number(netProfitVal.toFixed(3)),
    missingCostCount: missingCost,
  };
}

/**
 * Generate next reference number in format INV-YYYY-XXXX
 */
async function generateNextReferenceNumber(): Promise<string> {
  const currentYear = new Date().getFullYear();
  const prefix = `INV-${currentYear}-`;
  
  const latestCount = await prisma.inventoryCount.findFirst({
    where: {
      referenceNumber: { startsWith: prefix }
    },
    orderBy: { referenceNumber: 'desc' },
    select: { referenceNumber: true }
  });

  if (!latestCount || !latestCount.referenceNumber) {
    return `${prefix}0001`;
  }

  const parts = latestCount.referenceNumber.split('-');
  const seqStr = parts[parts.length - 1];
  const nextSeq = parseInt(seqStr, 10) + 1;
  if (isNaN(nextSeq)) {
    return `${prefix}0001`;
  }

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

/**
 * 1. GET ALL INVENTORY COUNTS
 */
export async function getInventoryCountsAction(filters?: {
  status?: string;
  type?: string;
  search?: string;
}) {
  await requireAdmin();

  const where: any = {};
  if (filters?.status && filters.status !== 'ALL') {
    where.status = filters.status;
  }
  if (filters?.type && filters.type !== 'ALL') {
    where.type = filters.type;
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { referenceNumber: { contains: q, mode: 'insensitive' } },
      { title: { contains: q, mode: 'insensitive' } },
      { notes: { contains: q, mode: 'insensitive' } },
    ];
  }

  const counts = await prisma.inventoryCount.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      items: {
        select: {
          id: true,
          costPriceSnapshot: true,
          salePriceSnapshot: true,
          validQuantity: true,
          expiredQuantity: true,
          damagedQuantity: true,
          nearExpiryQuantity: true,
        }
      },
      _count: {
        select: { items: true, revisions: true }
      }
    }
  });

  const formatted = counts.map(c => {
    const calculatedItems = c.items.map(calculateItemFinancials);
    const summary = computeSummary(calculatedItems);
    return {
      id: c.id,
      referenceNumber: c.referenceNumber,
      title: c.title,
      countDate: c.countDate.toISOString(),
      type: c.type,
      status: c.status,
      notes: c.notes,
      createdBy: c.createdBy,
      createdById: c.createdById,
      approvedBy: c.approvedBy,
      approvedAt: c.approvedAt ? c.approvedAt.toISOString() : null,
      revisionOfId: c.revisionOfId,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      itemsCount: c._count.items,
      revisionsCount: c._count.revisions,
      summary,
    };
  });

  return { success: true, counts: formatted };
}

/**
 * 2. GET SINGLE INVENTORY COUNT WITH FULL DETAILS
 */
export async function getInventoryCountByIdAction(id: string) {
  await requireAdmin();

  const count = await prisma.inventoryCount.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { createdAt: 'asc' }
      },
      auditLogs: {
        orderBy: { createdAt: 'desc' },
        take: 50
      },
      revisionOf: {
        select: { id: true, referenceNumber: true, title: true }
      },
      revisions: {
        select: { id: true, referenceNumber: true, title: true, status: true, countDate: true }
      }
    }
  });

  if (!count) {
    return { success: false, error: 'سجل الجرد غير موجود' };
  }

  const calculatedItems = count.items.map(calculateItemFinancials);
  const summary = computeSummary(calculatedItems);

  return {
    success: true,
    count: {
      id: count.id,
      referenceNumber: count.referenceNumber,
      title: count.title,
      countDate: count.countDate.toISOString(),
      type: count.type,
      status: count.status,
      notes: count.notes,
      createdBy: count.createdBy,
      createdById: count.createdById,
      approvedBy: count.approvedBy,
      approvedAt: count.approvedAt ? count.approvedAt.toISOString() : null,
      revisionOfId: count.revisionOfId,
      revisionOf: count.revisionOf,
      revisions: count.revisions,
      createdAt: count.createdAt.toISOString(),
      updatedAt: count.updatedAt.toISOString(),
      items: calculatedItems,
      summary,
      auditLogs: count.auditLogs.map(a => ({
        id: a.id,
        action: a.action,
        performedBy: a.performedBy,
        details: a.details,
        reason: a.reason,
        createdAt: a.createdAt.toISOString(),
      }))
    }
  };
}

/**
 * 3. CREATE NEW INVENTORY COUNT (Starts empty, no pre-fill)
 */
export async function createInventoryCountAction(data: {
  title: string;
  countDate?: string;
  type?: 'FULL' | 'PARTIAL' | 'CUSTOM';
  notes?: string;
}): Promise<{ success: true; count: any } | { success: false; error: string }> {
  try {
    const session = await requireAdmin();
    const employeeName = session.employee?.name || 'مدير النظام';
    const employeeId = session.employee?.id;

    const referenceNumber = await generateNextReferenceNumber();
    const countDate = data.countDate ? new Date(data.countDate) : new Date();

    const newCount = await prisma.inventoryCount.create({
      data: {
        referenceNumber,
        title: data.title.trim() || `الجرد الفعلي ${referenceNumber}`,
        countDate,
        type: data.type || 'FULL',
        status: 'DRAFT',
        notes: data.notes?.trim() || null,
        createdBy: employeeName,
        createdById: employeeId,
        auditLogs: {
          create: {
            action: 'CREATED',
            performedBy: employeeName,
            details: JSON.stringify({ referenceNumber, title: data.title, type: data.type || 'FULL' }),
            reason: 'إنشاء سجل جرد فعلي جديد'
          }
        }
      }
    });

    revalidatePath('/admin/inventory-counts');
    return { success: true, count: newCount };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل إنشاء سجل الجرد' };
  }
}

/**
 * 4. UPDATE INVENTORY COUNT HEADER (Draft only)
 */
export async function updateInventoryCountAction(id: string, data: {
  title?: string;
  countDate?: string;
  type?: 'FULL' | 'PARTIAL' | 'CUSTOM';
  notes?: string;
}) {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';

  const existing = await prisma.inventoryCount.findUnique({
    where: { id },
    select: { status: true }
  });

  if (!existing) {
    return { success: false, error: 'سجل الجرد غير موجود' };
  }

  if (existing.status === 'APPROVED' || existing.status === 'ARCHIVED') {
    return { success: false, error: 'لا يمكن تعديل سجل جرد معتمد أو مؤرشف. يرجى إنشاء نسخة تصحيحية إن لزم.' };
  }

  const updated = await prisma.inventoryCount.update({
    where: { id },
    data: {
      title: data.title?.trim() || undefined,
      countDate: data.countDate ? new Date(data.countDate) : undefined,
      type: data.type || undefined,
      notes: data.notes !== undefined ? (data.notes.trim() || null) : undefined,
      auditLogs: {
        create: {
          action: 'STATUS_CHANGED',
          performedBy: employeeName,
          details: JSON.stringify(data),
          reason: 'تحديث بيانات الجرد الأساسية'
        }
      }
    }
  });

  revalidatePath('/admin/inventory-counts');
  revalidatePath(`/admin/inventory-counts/${id}`);
  return { success: true, count: updated };
}

/**
 * 5. DELETE INVENTORY COUNT (Drafts only!)
 */
export async function deleteInventoryCountAction(id: string) {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';

  const existing = await prisma.inventoryCount.findUnique({
    where: { id },
    select: { status: true, referenceNumber: true }
  });

  if (!existing) {
    return { success: false, error: 'سجل الجرد غير موجود' };
  }

  if (existing.status === 'APPROVED' || existing.status === 'ARCHIVED') {
    return { success: false, error: 'ممنوع حذف سجل جرد معتمد لحماية السجلات المالية والمحاسبية.' };
  }

  await prisma.inventoryCount.delete({
    where: { id }
  });

  revalidatePath('/admin/inventory-counts');
  return { success: true, message: `تم حذف مسودة الجرد ${existing.referenceNumber} بنجاح.` };
}

/**
 * 6. SEARCH PRODUCTS IN LIVE CATALOG FOR ADDING TO INVENTORY
 */
export async function searchCatalogProductsForInventoryAction(query: string) {
  await requireAdmin();

  const q = query.trim().toLowerCase();
  if (!q) {
    return { success: true, products: [] };
  }

  const products = await prisma.product.findMany({
    where: {
      OR: [
        { nameAr: { contains: q, mode: 'insensitive' } },
        { nameEn: { contains: q, mode: 'insensitive' } },
        { sku: { contains: q, mode: 'insensitive' } },
        {
          variants: {
            some: {
              OR: [
                { barcode: { contains: q, mode: 'insensitive' } },
                { sku: { contains: q, mode: 'insensitive' } },
                { shade: { contains: q, mode: 'insensitive' } },
                { colorName: { contains: q, mode: 'insensitive' } },
              ]
            }
          }
        }
      ]
    },
    take: 25,
    include: {
      category: { select: { name: true } },
      images: {
        where: { isMain: true },
        take: 1,
        select: { url: true }
      },
      variants: {
        where: { isActive: true },
        select: {
          id: true,
          sku: true,
          barcode: true,
          shade: true,
          size: true,
          colorName: true,
          colorHex: true,
          imageUrl: true,
          price: true, // fils
          costPrice: true, // fils
        }
      }
    }
  });

  const formatted: Array<{
    productId: string;
    variantId: string;
    nameAr: string;
    barcode: string;
    category: string;
    variantName: string;
    imageUrl: string | null;
    costPriceJod: number;
    salePriceJod: number;
    needsCostWarning: boolean;
  }> = [];

  for (const p of products) {
    const mainImg = p.images[0]?.url || null;
    const catName = p.category?.name || 'عام';

    if (p.variants.length === 0) {
      formatted.push({
        productId: p.id,
        variantId: '',
        nameAr: p.nameAr,
        barcode: p.sku || '',
        category: catName,
        variantName: 'قياسي',
        imageUrl: mainImg,
        costPriceJod: 0,
        salePriceJod: 0,
        needsCostWarning: true,
      });
    } else {
      for (const v of p.variants) {
        const costJod = v.costPrice ? Number((v.costPrice / 1000).toFixed(3)) : 0;
        const saleJod = v.price ? Number((v.price / 1000).toFixed(3)) : 0;
        const isPlaceholder = !v.size || ['standard', 'standerd', 'default', 'عادي', 'قياسي'].includes(String(v.size).trim().toLowerCase());
        const variantDesc = v.shade || v.colorName || (!isPlaceholder ? v.size : 'منتج بسيط');
        
        formatted.push({
          productId: p.id,
          variantId: v.id,
          nameAr: p.nameAr,
          barcode: v.barcode || v.sku || '',
          category: catName,
          variantName: variantDesc,
          imageUrl: v.imageUrl || mainImg,
          costPriceJod: costJod,
          salePriceJod: saleJod,
          needsCostWarning: costJod <= 0,
        });
      }
    }
  }

  return { success: true, products: formatted };
}

/**
 * 7. ADD ITEM TO INVENTORY COUNT
 * If barcode/variant already exists, returns existingItemId so UI scrolls to it without duplicating!
 */
export async function addInventoryCountItemAction(
  inventoryCountId: string,
  data: {
    productId?: string;
    variantId?: string;
    productName: string;
    barcode?: string;
    category?: string;
    variantName?: string;
    imageUrl?: string;
    costPrice: number;
    salePrice: number;
    validQuantity?: number;
    expiredQuantity?: number;
    damagedQuantity?: number;
    nearExpiryQuantity?: number;
    expiryDate?: string;
    batchDetails?: string;
    notes?: string;
  }
) {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';

  const count = await prisma.inventoryCount.findUnique({
    where: { id: inventoryCountId },
    select: { status: true }
  });

  if (!count) {
    return { success: false, error: 'سجل الجرد غير موجود' };
  }

  if (count.status === 'APPROVED' || count.status === 'ARCHIVED') {
    return { success: false, error: 'لا يمكن إضافة أصناف لسجل جرد معتمد' };
  }

  // Check if item already exists in this count by variantId or barcode
  let existingItem = null;
  if (data.variantId) {
    existingItem = await prisma.inventoryCountItem.findFirst({
      where: {
        inventoryCountId,
        variantId: data.variantId
      }
    });
  } else if (data.barcode?.trim()) {
    existingItem = await prisma.inventoryCountItem.findFirst({
      where: {
        inventoryCountId,
        barcodeSnapshot: data.barcode.trim()
      }
    });
  }

  if (existingItem) {
    return {
      success: true,
      alreadyExists: true,
      existingItemId: existingItem.id,
      message: 'المنتج مضاف مسبقاً في مسودة الجرد. تم الانتقال لصفه لتعديل الكمية.'
    };
  }

  const costDecimal = new Prisma.Decimal(Math.max(0, Number(data.costPrice || 0)).toFixed(3));
  const saleDecimal = new Prisma.Decimal(Math.max(0, Number(data.salePrice || 0)).toFixed(3));

  const newItem = await prisma.inventoryCountItem.create({
    data: {
      inventoryCountId,
      productId: data.productId || null,
      variantId: data.variantId || null,
      productNameSnapshot: data.productName.trim(),
      barcodeSnapshot: data.barcode?.trim() || null,
      categorySnapshot: data.category?.trim() || null,
      variantSnapshot: data.variantName?.trim() || null,
      imageUrlSnapshot: data.imageUrl || null,
      costPriceSnapshot: costDecimal,
      salePriceSnapshot: saleDecimal,
      validQuantity: Math.max(0, Number(data.validQuantity || 0)),
      expiredQuantity: Math.max(0, Number(data.expiredQuantity || 0)),
      damagedQuantity: Math.max(0, Number(data.damagedQuantity || 0)),
      nearExpiryQuantity: Math.max(0, Number(data.nearExpiryQuantity || 0)),
      expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
      batchDetails: data.batchDetails?.trim() || null,
      notes: data.notes?.trim() || null,
    }
  });

  await prisma.inventoryCountAudit.create({
    data: {
      inventoryCountId,
      action: 'ITEM_ADDED',
      performedBy: employeeName,
      details: JSON.stringify({
        itemId: newItem.id,
        name: newItem.productNameSnapshot,
        barcode: newItem.barcodeSnapshot,
        costPrice: data.costPrice,
        salePrice: data.salePrice,
      }),
      reason: 'إضافة صنف لمسودة الجرد'
    }
  });

  revalidatePath(`/admin/inventory-counts/${inventoryCountId}`);
  return { success: true, item: newItem, alreadyExists: false };
}

/**
 * 8. UPDATE ITEM QUANTITIES, PRICES, OR NOTES IN INVENTORY DRAFT
 */
export async function updateInventoryCountItemAction(
  itemId: string,
  data: {
    costPrice?: number;
    salePrice?: number;
    priceAdjustmentReason?: string;
    validQuantity?: number;
    expiredQuantity?: number;
    damagedQuantity?: number;
    nearExpiryQuantity?: number;
    expiryDate?: string | null;
    batchDetails?: string | null;
    notes?: string | null;
  }
) {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';

  const item = await prisma.inventoryCountItem.findUnique({
    where: { id: itemId },
    include: { inventoryCount: { select: { status: true, id: true } } }
  });

  if (!item) {
    return { success: false, error: 'الصنف غير موجود' };
  }

  if (item.inventoryCount.status === 'APPROVED' || item.inventoryCount.status === 'ARCHIVED') {
    return { success: false, error: 'ممنوع تعديل صنف في سجل جرد معتمد' };
  }

  const updateData: any = {};
  if (data.validQuantity !== undefined) {
    updateData.validQuantity = Math.max(0, Math.floor(Number(data.validQuantity)));
  }
  if (data.expiredQuantity !== undefined) {
    updateData.expiredQuantity = Math.max(0, Math.floor(Number(data.expiredQuantity)));
  }
  if (data.damagedQuantity !== undefined) {
    updateData.damagedQuantity = Math.max(0, Math.floor(Number(data.damagedQuantity)));
  }
  if (data.nearExpiryQuantity !== undefined) {
    updateData.nearExpiryQuantity = Math.max(0, Math.floor(Number(data.nearExpiryQuantity)));
  }
  if (data.costPrice !== undefined) {
    updateData.costPriceSnapshot = new Prisma.Decimal(Math.max(0, Number(data.costPrice)).toFixed(3));
  }
  if (data.salePrice !== undefined) {
    updateData.salePriceSnapshot = new Prisma.Decimal(Math.max(0, Number(data.salePrice)).toFixed(3));
  }
  if (data.expiryDate !== undefined) {
    updateData.expiryDate = data.expiryDate ? new Date(data.expiryDate) : null;
  }
  if (data.batchDetails !== undefined) {
    updateData.batchDetails = data.batchDetails?.trim() || null;
  }
  if (data.notes !== undefined) {
    updateData.notes = data.notes?.trim() || null;
  }

  const updatedItem = await prisma.inventoryCountItem.update({
    where: { id: itemId },
    data: updateData
  });

  // Log price adjustments specifically if price changed
  const isPriceChange = data.costPrice !== undefined || data.salePrice !== undefined;
  await prisma.inventoryCountAudit.create({
    data: {
      inventoryCountId: item.inventoryCountId,
      action: isPriceChange ? 'PRICE_ADJUSTED' : 'ITEM_UPDATED',
      performedBy: employeeName,
      details: JSON.stringify({
        itemId,
        productName: item.productNameSnapshot,
        changes: updateData
      }),
      reason: data.priceAdjustmentReason || 'تعديل بيانات الصنف أو الكميات'
    }
  });

  revalidatePath(`/admin/inventory-counts/${item.inventoryCountId}`);
  return { success: true, item: updatedItem };
}

/**
 * 9. REMOVE ITEM FROM INVENTORY COUNT (Draft only)
 */
export async function removeInventoryCountItemAction(itemId: string) {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';

  const item = await prisma.inventoryCountItem.findUnique({
    where: { id: itemId },
    include: { inventoryCount: { select: { status: true, id: true } } }
  });

  if (!item) {
    return { success: false, error: 'الصنف غير موجود' };
  }

  if (item.inventoryCount.status === 'APPROVED' || item.inventoryCount.status === 'ARCHIVED') {
    return { success: false, error: 'ممنوع حذف صنف من سجل جرد معتمد' };
  }

  await prisma.inventoryCountItem.delete({
    where: { id: itemId }
  });

  await prisma.inventoryCountAudit.create({
    data: {
      inventoryCountId: item.inventoryCountId,
      action: 'ITEM_DELETED',
      performedBy: employeeName,
      details: JSON.stringify({ itemId, productName: item.productNameSnapshot }),
      reason: 'حذف صنف من مسودة الجرد'
    }
  });

  revalidatePath(`/admin/inventory-counts/${item.inventoryCountId}`);
  return { success: true, message: 'تم حذف الصنف من الجرد' };
}

/**
 * 10. CHANGE STATUS (DRAFT <-> IN_REVIEW)
 */
export async function setInventoryCountStatusAction(id: string, status: 'DRAFT' | 'IN_REVIEW') {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';

  const count = await prisma.inventoryCount.findUnique({
    where: { id },
    select: { status: true }
  });

  if (!count) {
    return { success: false, error: 'سجل الجرد غير موجود' };
  }

  if (count.status === 'APPROVED' || count.status === 'ARCHIVED') {
    return { success: false, error: 'لا يمكن تغيير حالة سجل جرد معتمد أو مؤرشف' };
  }

  const updated = await prisma.inventoryCount.update({
    where: { id },
    data: {
      status,
      auditLogs: {
        create: {
          action: 'STATUS_CHANGED',
          performedBy: employeeName,
          details: JSON.stringify({ from: count.status, to: status }),
          reason: status === 'IN_REVIEW' ? 'تحويل السجل إلى قيد المراجعة' : 'إرجاع السجل إلى مسودة للتعديل'
        }
      }
    }
  });

  revalidatePath('/admin/inventory-counts');
  revalidatePath(`/admin/inventory-counts/${id}`);
  return { success: true, count: updated };
}

/**
 * 11. APPROVE INVENTORY COUNT (Database Transaction Safe!)
 * Freezes all items and records approval timestamp.
 */
export async function approveInventoryCountAction(id: string) {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';
  const employeeId = session.employee?.id;

  const count = await prisma.inventoryCount.findUnique({
    where: { id },
    include: {
      items: true
    }
  });

  if (!count) {
    return { success: false, error: 'سجل الجرد غير موجود' };
  }

  if (count.status === 'APPROVED') {
    return { success: false, error: 'سجل الجرد معتمد بالفعل مسبقاً' };
  }

  if (count.items.length === 0) {
    return { success: false, error: 'لا يمكن اعتماد سجل جرد فارغ بدون أصناف' };
  }

  // Check if any product has zero cost price
  const missingCostItems = count.items.filter(it => {
    const cost = it.costPriceSnapshot instanceof Prisma.Decimal 
      ? it.costPriceSnapshot.toNumber() 
      : Number(it.costPriceSnapshot || 0);
    return cost <= 0;
  });

  if (missingCostItems.length > 0) {
    return {
      success: false,
      error: `يوجد ${missingCostItems.length} صنف بدون سعر تكلفة. يجب إدخال سعر التكلفة لجميع الأصناف قبل الاعتماد المالي.`
    };
  }

  // Execute in single transaction to ensure atomicity
  const approved = await prisma.$transaction(async (tx) => {
    const res = await tx.inventoryCount.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedBy: employeeName,
        approvedById: employeeId,
        approvedAt: new Date(),
      }
    });

    await tx.inventoryCountAudit.create({
      data: {
        inventoryCountId: id,
        action: 'APPROVED',
        performedBy: employeeName,
        details: JSON.stringify({
          itemsCount: count.items.length,
          approvedAt: new Date().toISOString()
        }),
        reason: 'اعتماد كشف الجرد الفعلي للمخزون وتثبيت البيانات نهائياً'
      }
    });

    return res;
  });

  revalidatePath('/admin/inventory-counts');
  revalidatePath(`/admin/inventory-counts/${id}`);
  return { success: true, count: approved };
}

/**
 * 12. ARCHIVE INVENTORY COUNT
 */
export async function archiveInventoryCountAction(id: string) {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';

  const count = await prisma.inventoryCount.findUnique({
    where: { id },
    select: { status: true }
  });

  if (!count) {
    return { success: false, error: 'سجل الجرد غير موجود' };
  }

  if (count.status !== 'APPROVED') {
    return { success: false, error: 'يمكن أرشفة السجلات المعتمدة فقط' };
  }

  const updated = await prisma.inventoryCount.update({
    where: { id },
    data: {
      status: 'ARCHIVED',
      auditLogs: {
        create: {
          action: 'ARCHIVED',
          performedBy: employeeName,
          reason: 'أرشفة كشف الجرد المعتمد'
        }
      }
    }
  });

  revalidatePath('/admin/inventory-counts');
  revalidatePath(`/admin/inventory-counts/${id}`);
  return { success: true, count: updated };
}

/**
 * 13. CREATE REVISION OF APPROVED INVENTORY COUNT
 * When an error is discovered in an approved count, a linked revision is created
 * preserving the original record for auditing integrity.
 */
export async function createInventoryCountRevisionAction(id: string) {
  const session = await requireAdmin();
  const employeeName = session.employee?.name || 'مدير النظام';
  const employeeId = session.employee?.id;

  const original = await prisma.inventoryCount.findUnique({
    where: { id },
    include: { items: true }
  });

  if (!original) {
    return { success: false, error: 'سجل الجرد الأصلي غير موجود' };
  }

  if (original.status !== 'APPROVED' && original.status !== 'ARCHIVED') {
    return { success: false, error: 'يمكن إنشاء نسخة تصحيحية فقط للسجلات المعتمدة أو المؤرشفة' };
  }

  const newRef = await generateNextReferenceNumber();

  // Create revision with all items cloned as draft
  const revision = await prisma.$transaction(async (tx) => {
    const rev = await tx.inventoryCount.create({
      data: {
        referenceNumber: newRef,
        title: `${original.title} (نسخة تصحيحية)`,
        countDate: original.countDate,
        type: original.type,
        status: 'DRAFT',
        notes: `نسخة تصحيحية مرتبطة بالجرد الأصلي: ${original.referenceNumber}`,
        createdBy: employeeName,
        createdById: employeeId,
        revisionOfId: original.id,
        items: {
          create: original.items.map(it => ({
            productId: it.productId,
            variantId: it.variantId,
            productNameSnapshot: it.productNameSnapshot,
            barcodeSnapshot: it.barcodeSnapshot,
            categorySnapshot: it.categorySnapshot,
            variantSnapshot: it.variantSnapshot,
            imageUrlSnapshot: it.imageUrlSnapshot,
            costPriceSnapshot: it.costPriceSnapshot,
            salePriceSnapshot: it.salePriceSnapshot,
            validQuantity: it.validQuantity,
            expiredQuantity: it.expiredQuantity,
            damagedQuantity: it.damagedQuantity,
            nearExpiryQuantity: it.nearExpiryQuantity,
            expiryDate: it.expiryDate,
            batchDetails: it.batchDetails,
            notes: it.notes,
          }))
        }
      }
    });

    await tx.inventoryCountAudit.create({
      data: {
        inventoryCountId: rev.id,
        action: 'REVISION_CREATED',
        performedBy: employeeName,
        details: JSON.stringify({ originalId: original.id, originalReference: original.referenceNumber }),
        reason: `إنشاء نسخة تصحيحية للجرد المعتمد رقم ${original.referenceNumber}`
      }
    });

    await tx.inventoryCountAudit.create({
      data: {
        inventoryCountId: original.id,
        action: 'REVISION_CREATED',
        performedBy: employeeName,
        details: JSON.stringify({ revisionId: rev.id, revisionReference: rev.referenceNumber }),
        reason: `تم إنشاء نسخة تصحيحية مرتبطة برقم ${rev.referenceNumber}`
      }
    });

    return rev;
  });

  revalidatePath('/admin/inventory-counts');
  return { success: true, count: revision };
}

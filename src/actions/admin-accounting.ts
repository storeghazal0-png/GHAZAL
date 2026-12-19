'use server';

// Admin-only accounting corrections: delete an invoice, fix a product cost
// retroactively, and read the real profit figures.

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/dal';
import { formatJordanDate } from '@/lib/date';
import { calculateCourierBatchSettlement } from '@/lib/money';
import { applyCostToPastSales, lineBelongsToVariant } from '@/lib/retro-cost';
import { deleteSaleRecords, purgeSaleFromMemory } from '@/lib/sale-deletion';
import { profitLines, saleProfitLines, ProfitRecord } from '@/lib/sale-accounting';
import { invalidateLivePOSCatalog } from '@/actions/pos';
import { incrementCacheVersion } from '@/lib/cache-invalidation';

const PATHS = ['/admin/settlements', '/admin/reports', '/admin/dashboard', '/admin/sales', '/admin/pos/sales', '/admin/pos/shifts', '/admin/pos/cash', '/admin/orders'];

function revalidateAccounting() {
  for (const path of PATHS) {
    try {
      revalidatePath(path);
    } catch {}
  }
}

/** Removes a deleted online order from its courier batch and recalculates the batch. */
async function removeOrderFromCourierBatches(tx: any, orderId: string) {
  const row = await tx.siteSettings.findUnique({ where: { key: 'ghazal_courier_batches' } });
  if (!row?.value) return;
  const batches: any[] = JSON.parse(row.value);
  const touched = batches.filter((b) => b.orders?.some((o: any) => o.orderId === orderId));
  if (touched.length === 0) return;

  for (const batch of touched) {
    if ((batch.remittedFils || 0) > 0 || batch.status === 'SETTLED') {
      throw new Error(`لا يمكن حذف الطلب لأنه ضمن إرسالية توصيل مورَّدة (#${batch.batchNumber})`);
    }
    batch.orders = batch.orders.filter((o: any) => o.orderId !== orderId);
    const totals = calculateCourierBatchSettlement(
      batch.orders.map((o: any) => ({ ...o, storeBearsDeliveryCost: o.status === 'CANCELLED' && o.deliveryFeeFils > 0 }))
    );
    Object.assign(batch, {
      totalExpectedCodFils: totals.totalExpectedCodFils,
      totalCollectedCodFils: totals.totalCollectedCodFils,
      totalCodFils: totals.totalCodFils,
      totalDeliveryFeeFils: totals.totalDeliveryFeeFils,
      totalReturnFeeFils: totals.totalReturnFeeFils,
      totalCourierFeesFils: totals.totalCourierFeesFils,
      netSettlementFils: totals.netSettlementFils,
      storeReceivableFils: totals.storeReceivableFils,
      companyPayableFils: totals.companyPayableFils,
      remainingFils: totals.remainingBalanceFils,
      deliveredOrdersCount: totals.deliveredOrdersCount,
      returnedOrdersCount: totals.returnedOrdersCount,
      inTransitOrdersCount: totals.inTransitOrdersCount,
      updatedAt: new Date().toISOString(),
    });
  }

  await tx.siteSettings.update({
    where: { key: 'ghazal_courier_batches' },
    data: { value: JSON.stringify(batches.filter((b) => b.orders?.length > 0)) },
  });
}

/** `id` / `number` are the values shown in the central invoices table. */
export async function deleteInvoiceAction(data: { id: string; number: string }) {
  const session = await requireAdmin();
  const id = String(data?.id || '').replace(/^inv-/, '');
  const number = String(data?.number || '').trim();
  if (!id || !number) return { success: false as const, error: 'لم يتم تحديد الفاتورة' };

  try {
    const invoice = await prisma.invoice.findFirst({
      where: { OR: [{ id }, { number }] },
      select: { saleId: true, orderId: true },
    });

    const sale = invoice?.orderId
      ? null
      : await prisma.sale.findFirst({
          where: invoice?.saleId ? { id: invoice.saleId } : { OR: [{ id }, { reference: number }] },
          include: { items: true, payments: true, invoice: true, returns: { include: { items: true } } },
        });

    if (sale) {
      await prisma.$transaction((tx) => deleteSaleRecords(tx, sale, session.employeeId), { maxWait: 10000, timeout: 30000 });
      purgeSaleFromMemory([sale.id, sale.reference, sale.invoice?.number]);
      revalidateAccounting();
      return { success: true as const, source: 'POS' as const, deletedId: sale.id, number };
    }

    const order = await prisma.order.findFirst({
      where: invoice?.orderId ? { id: invoice.orderId } : { OR: [{ id }, { reference: number }] },
      include: { items: true, invoice: true },
    });

    if (order) {
      await prisma.$transaction(async (tx) => {
        await removeOrderFromCourierBatches(tx, order.id);
        await tx.invoice.deleteMany({ where: { orderId: order.id } });
        await tx.orderStatusHistory.deleteMany({ where: { orderId: order.id } });
        await tx.orderItem.deleteMany({ where: { orderId: order.id } });
        await tx.inventoryMovement.deleteMany({ where: { reference: order.reference } });
        await tx.order.delete({ where: { id: order.id } });
        await tx.auditLog.create({
          data: {
            employeeId: session.employeeId,
            action: 'ORDER_DELETED',
            entityType: 'Order',
            entityId: order.id,
            details: JSON.stringify({
              reference: order.reference,
              invoiceNumber: order.invoice?.number || null,
              totalFils: order.totalAmount,
              customerName: order.customerName,
              items: order.items.map((i) => ({ sku: i.sku, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice })),
            }),
          },
        });
      });
      purgeSaleFromMemory([order.id, order.reference, order.invoice?.number]);
      revalidateAccounting();
      return { success: true as const, source: 'STOREFRONT' as const, deletedId: order.id, number };
    }

    return { success: false as const, error: 'الفاتورة غير موجودة (ربما حُذفت مسبقاً)' };
  } catch (error: any) {
    console.error('deleteInvoiceAction failed:', error);
    return { success: false as const, error: error.message || 'فشل حذف الفاتورة' };
  }
}

export async function updateVariantCostAction(data: { variantId: string; costFils: number }) {
  const session = await requireAdmin();
  const { variantId, costFils } = data || {};
  if (!variantId || !Number.isInteger(costFils) || costFils <= 0 || costFils > 100_000_000) {
    return { success: false as const, error: 'أدخل سعر تكلفة صحيحاً أكبر من صفر' };
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const variant = await tx.productVariant.findUnique({ where: { id: variantId }, include: { product: true } });
        if (!variant) throw new Error('الصنف غير موجود');
        await tx.productVariant.update({ where: { id: variantId }, data: { costPrice: costFils } });
        return applyCostToPastSales(tx, variant, costFils, session.employeeId);
      },
      { maxWait: 10000, timeout: 60000 }
    );
    await invalidateLivePOSCatalog();
    await incrementCacheVersion('pos_catalog').catch(() => {});
    revalidateAccounting();
    return { success: true as const, ...result };
  } catch (error: any) {
    console.error('updateVariantCostAction failed:', error);
    return { success: false as const, error: error.message || 'فشل تعديل التكلفة' };
  }
}

export interface VariantCostRow {
  variantId: string;
  name: string;
  detail: string;
  sku: string;
  priceFils: number;
  costFils: number;
  soldQuantity: number;
  /** Past units whose stored cost differs from the product's current cost, or is missing. */
  mismatchedQuantity: number;
}

export interface ProfitData {
  records: ProfitRecord[];
  variants: VariantCostRow[];
}

export async function getProfitData(): Promise<ProfitData> {
  await requireAdmin();
  try {
    const [sales, orders, variants] = await Promise.all([
      prisma.sale.findMany({
        where: { source: { not: 'STOREFRONT' }, NOT: { reference: { startsWith: 'SALE-ORD-' } } },
        include: { items: true, returns: { include: { items: true } }, invoice: { select: { taxModeSnapshot: true } } },
      }),
      prisma.order.findMany({ where: { status: { notIn: ['CANCELLED', 'RETURNED'] } }, include: { items: true } }),
      prisma.productVariant.findMany({
        select: {
          id: true, sku: true, barcode: true, size: true, shade: true, colorName: true, price: true, costPrice: true,
          product: { select: { nameAr: true, sku: true, category: { select: { name: true } } } },
        },
      }),
    ]);

    const variantById = new Map(variants.map((v) => [v.id, v]));
    const categoryOf = (variantId: string) => variantById.get(variantId)?.product?.category?.name || 'غير مصنف';
    const toRecord = (id: string, channel: 'POS' | 'ONLINE', date: Date, lines: ReturnType<typeof profitLines>): ProfitRecord => ({
      id,
      channel,
      day: formatJordanDate(date),
      lines: lines.map((l) => ({ ...l, category: categoryOf(l.variantId) })),
    });

    const records = [
      ...sales.map((s) => toRecord(s.id, 'POS', s.completedAt || s.createdAt, saleProfitLines(s))),
      ...orders.map((o) => toRecord(o.id, 'ONLINE', o.createdAt, profitLines(o.items, o.totalAmount))),
    ];

    const sold = new Map<string, { quantity: number; mismatched: number }>();
    for (const line of [...sales.flatMap((s) => s.items), ...orders.flatMap((o) => o.items)]) {
      const variant = variantById.get(line.variantId);
      if (!variant || !lineBelongsToVariant(line, variant)) continue;
      const entry = sold.get(variant.id) || { quantity: 0, mismatched: 0 };
      entry.quantity += line.quantity;
      if (!line.costPrice || line.costPrice !== (variant.costPrice || 0)) entry.mismatched += line.quantity;
      sold.set(variant.id, entry);
    }

    const rows: VariantCostRow[] = variants.map((v) => ({
      variantId: v.id,
      name: v.product?.nameAr || v.sku,
      detail: [v.size, v.shade, v.colorName].filter((x) => x && x !== 'Standard').join(' · '),
      sku: v.barcode || v.sku,
      priceFils: v.price,
      costFils: v.costPrice || 0,
      soldQuantity: sold.get(v.id)?.quantity || 0,
      mismatchedQuantity: sold.get(v.id)?.mismatched || 0,
    }));
    rows.sort((a, b) => b.soldQuantity - a.soldQuantity || a.name.localeCompare(b.name, 'ar'));

    return { records, variants: rows };
  } catch (error) {
    console.warn('getProfitData failed:', error);
    return { records: [], variants: [] };
  }
}

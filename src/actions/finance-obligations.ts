'use server';

import { prisma } from '@/lib/db';
import { requireAuth } from '@/lib/dal';
import { revalidatePath } from 'next/cache';

// ====================================================================
// TYPES & INTERFACES FOR FINANCIAL OBLIGATIONS & DEBT MANAGEMENT
// ====================================================================

export interface FinancialPartySummary {
  id: string;
  name: string;
  companyName: string | null;
  phone: string | null;
  type: string; // 'SUPPLIER' | 'CREDITOR' | 'DEBTOR' | 'OWNER'
  category: string | null;
  openingDebtFils: number;
  notes: string | null;
  isActive: boolean;
  totalObligationsFils: number;
  totalPaidFils: number;
  remainingDebtFils: number;
  unpaidCount: number;
  lastActivityDate: string | null;
}

export interface FinancialObligationRecord {
  id: string;
  obligationNumber: string;
  partyId: string;
  partyName: string;
  partyType: string;
  type: string; // 'SUPPLIER_PURCHASE' | 'STORE_DEBT' | 'STORE_RECEIVABLE' | 'OPENING_BALANCE'
  description: string;
  invoiceRef: string | null;
  totalAmountFils: number;
  paidAmountFils: number;
  remainingFils: number;
  status: string; // 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'CANCELLED'
  issueDate: string;
  dueDate: string | null;
  attachmentUrl: string | null;
  notes: string | null;
  createdByName: string | null;
}

export interface FinancialPaymentRecord {
  id: string;
  paymentNumber: string;
  partyId: string;
  partyName: string;
  type: string; // 'PAYMENT_OUT' | 'RECEIPT_IN'
  amountFils: number;
  paymentSource: string; // 'CASHIER_DRAWER' | 'BANK_TRANSFER' | 'OWNER_PERSONAL' | 'OTHER'
  shiftId: string | null;
  paidAt: string;
  employeeName: string;
  receiptRef: string | null;
  notes: string | null;
}

export interface FinancialHubData {
  parties: FinancialPartySummary[];
  obligations: FinancialObligationRecord[];
  payments: FinancialPaymentRecord[];
  summary: {
    totalSupplierDebtsFils: number;
    totalOtherDebtsFils: number;
    totalReceivablesFils: number;
    monthlyPaymentsFils: number;
    overdueDebtsFils: number;
    upcomingDebts7DaysFils: number;
    laterDebtsFils: number;
    netObligationsFils: number; // إجمالي الالتزامات بعد طرح المستحقات لصالح المحل
  };
}

export interface PartyStatementItem {
  date: string;
  type: 'OPENING' | 'PURCHASE' | 'PAYMENT' | 'ADJUSTMENT' | 'RECEIVABLE' | 'RECEIPT';
  reference: string;
  description: string;
  debitFils: number; // ذمة جديدة / مشتريات
  creditFils: number; // مسدد / دفعات
  runningBalanceFils: number;
  paymentSource?: string | null;
}

export interface PartyStatementData {
  party: {
    id: string;
    name: string;
    companyName: string | null;
    phone: string | null;
    type: string;
    category: string | null;
    openingDebtFils: number;
  };
  fromDate: string;
  toDate: string;
  openingBalanceFils: number;
  totalPurchasesFils: number;
  totalPaymentsFils: number;
  closingBalanceFils: number;
  items: PartyStatementItem[];
}

// ====================================================================
// 1. DATA RETRIEVAL (GET FINANCIAL HUB DATA)
// ====================================================================

export async function getFinancialHubData(): Promise<FinancialHubData> {
  await requireAuth();

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  // Fetch parties with their obligations and payments
  const parties = await prisma.financialParty.findMany({
    where: { isArchived: false },
    include: {
      obligations: {
        where: { status: { not: 'CANCELLED' } },
        orderBy: { issueDate: 'desc' }
      },
      payments: {
        orderBy: { paidAt: 'desc' },
        take: 1
      }
    },
    orderBy: { name: 'asc' }
  });

  const partySummaries: FinancialPartySummary[] = parties.map(p => {
    const totalObligationsFils = p.obligations.reduce((sum, o) => sum + o.totalAmountFils, 0);
    const totalPaidFils = p.obligations.reduce((sum, o) => sum + o.paidAmountFils, 0);
    const remainingDebtFils = p.obligations.reduce((sum, o) => sum + o.remainingFils, 0);
    const unpaidCount = p.obligations.filter(o => o.status !== 'PAID').length;
    const lastActivity = p.payments[0]?.paidAt || p.obligations[0]?.issueDate || p.createdAt;

    return {
      id: p.id,
      name: p.name,
      companyName: p.companyName,
      phone: p.phone,
      type: p.type,
      category: p.category,
      openingDebtFils: p.openingDebtFils,
      notes: p.notes,
      isActive: p.isActive,
      totalObligationsFils,
      totalPaidFils,
      remainingDebtFils,
      unpaidCount,
      lastActivityDate: lastActivity ? lastActivity.toISOString() : null
    };
  });

  // Fetch recent obligations
  const rawObligations = await prisma.financialObligation.findMany({
    where: { status: { not: 'CANCELLED' } },
    include: {
      party: { select: { name: true, type: true } },
      employee: { select: { name: true } }
    },
    orderBy: { issueDate: 'desc' },
    take: 200
  });

  const obligations: FinancialObligationRecord[] = rawObligations.map(o => {
    // Check if status should be OVERDUE
    let computedStatus = o.status;
    if (computedStatus !== 'PAID' && o.dueDate && new Date(o.dueDate) < now && o.remainingFils > 0) {
      computedStatus = 'OVERDUE';
    }

    return {
      id: o.id,
      obligationNumber: o.obligationNumber,
      partyId: o.partyId,
      partyName: o.party.name,
      partyType: o.party.type,
      type: o.type,
      description: o.description,
      invoiceRef: o.invoiceRef,
      totalAmountFils: o.totalAmountFils,
      paidAmountFils: o.paidAmountFils,
      remainingFils: o.remainingFils,
      status: computedStatus,
      issueDate: o.issueDate.toISOString(),
      dueDate: o.dueDate ? o.dueDate.toISOString() : null,
      attachmentUrl: o.attachmentUrl,
      notes: o.notes,
      createdByName: o.employee?.name || null
    };
  });

  // Fetch recent payments
  const rawPayments = await prisma.financialPayment.findMany({
    include: {
      party: { select: { name: true } },
      employee: { select: { name: true } }
    },
    orderBy: { paidAt: 'desc' },
    take: 200
  });

  const payments: FinancialPaymentRecord[] = rawPayments.map(p => ({
    id: p.id,
    paymentNumber: p.paymentNumber,
    partyId: p.partyId,
    partyName: p.party.name,
    type: p.type,
    amountFils: p.amountFils,
    paymentSource: p.paymentSource,
    shiftId: p.shiftId,
    paidAt: p.paidAt.toISOString(),
    employeeName: p.employee.name,
    receiptRef: p.receiptRef,
    notes: p.notes
  }));

  // Calculate high-level summary KPIs
  let totalSupplierDebtsFils = 0;
  let totalOtherDebtsFils = 0;
  let totalReceivablesFils = 0;
  let overdueDebtsFils = 0;
  let upcomingDebts7DaysFils = 0;
  let laterDebtsFils = 0;

  for (const o of obligations) {
    if (o.status === 'PAID') continue;

    if (o.type === 'SUPPLIER_PURCHASE' || (o.type === 'OPENING_BALANCE' && o.partyType === 'SUPPLIER')) {
      totalSupplierDebtsFils += o.remainingFils;
    } else if (o.type === 'STORE_DEBT' || (o.type === 'OPENING_BALANCE' && o.partyType === 'CREDITOR')) {
      totalOtherDebtsFils += o.remainingFils;
    } else if (o.type === 'STORE_RECEIVABLE' || o.partyType === 'DEBTOR') {
      totalReceivablesFils += o.remainingFils;
    }

    // Due date bucket analysis for debts (excluding receivables)
    if (o.type !== 'STORE_RECEIVABLE') {
      if (o.dueDate) {
        const d = new Date(o.dueDate);
        if (d < now) {
          overdueDebtsFils += o.remainingFils;
        } else if (d <= sevenDaysFromNow) {
          upcomingDebts7DaysFils += o.remainingFils;
        } else {
          laterDebtsFils += o.remainingFils;
        }
      } else {
        laterDebtsFils += o.remainingFils;
      }
    }
  }

  // Monthly payments made (CASH_OUT)
  const monthlyPayments = await prisma.financialPayment.aggregate({
    _sum: { amountFils: true },
    where: {
      type: 'PAYMENT_OUT',
      paidAt: { gte: startOfMonth }
    }
  });
  const monthlyPaymentsFils = monthlyPayments._sum.amountFils || 0;

  // Net obligations = (Supplier debts + Other debts) - Receivables owed to store
  const netObligationsFils = (totalSupplierDebtsFils + totalOtherDebtsFils) - totalReceivablesFils;

  return {
    parties: partySummaries,
    obligations,
    payments,
    summary: {
      totalSupplierDebtsFils,
      totalOtherDebtsFils,
      totalReceivablesFils,
      monthlyPaymentsFils,
      overdueDebtsFils,
      upcomingDebts7DaysFils,
      laterDebtsFils,
      netObligationsFils
    }
  };
}

// ====================================================================
// 2. FINANCIAL PARTIES ACTIONS (SUPPLIERS, CREDITORS, DEBTORS)
// ====================================================================

export async function createFinancialPartyAction(data: {
  name: string;
  companyName?: string;
  phone?: string;
  type?: 'SUPPLIER' | 'CREDITOR' | 'DEBTOR' | 'OWNER';
  category?: string;
  openingDebtFils?: number;
  notes?: string;
}) {
  const session = await requireAuth();

  if (!data.name || !data.name.trim()) {
    return { success: false, error: 'اسم المندوب أو الجهة مطلوب' };
  }

  const cleanOpeningFils = Math.max(0, Math.round(data.openingDebtFils || 0));

  try {
    const res = await prisma.$transaction(async (tx) => {
      const party = await tx.financialParty.create({
        data: {
          name: data.name.trim(),
          companyName: data.companyName?.trim() || null,
          phone: data.phone?.trim() || null,
          type: data.type || 'SUPPLIER',
          category: data.category?.trim() || null,
          openingDebtFils: cleanOpeningFils,
          notes: data.notes?.trim() || null
        }
      });

      // If there is an opening balance, create an initial obligation record
      if (cleanOpeningFils > 0) {
        await tx.financialObligation.create({
          data: {
            partyId: party.id,
            obligationNumber: `OPN-${Date.now().toString().slice(-6)}`,
            type: 'OPENING_BALANCE',
            description: `رصيد افتتاحي سابق للمورد: ${party.name}`,
            totalAmountFils: cleanOpeningFils,
            paidAmountFils: 0,
            remainingFils: cleanOpeningFils,
            status: 'UNPAID',
            createdByEmployeeId: session.employee.id,
            notes: 'رصيد افتتاحي مسجل عند إنشاء ملف المندوب/الجهة'
          }
        });
      }

      return party;
    });

    revalidatePath('/admin/settlements');
    return { success: true, party: res };
  } catch (error: any) {
    console.error('Error creating financial party:', error);
    return { success: false, error: error.message || 'فشل إضافة الجهة' };
  }
}

export async function updateFinancialPartyAction(id: string, data: {
  name: string;
  companyName?: string;
  phone?: string;
  category?: string;
  notes?: string;
  isActive?: boolean;
}) {
  await requireAuth();

  try {
    const updated = await prisma.financialParty.update({
      where: { id },
      data: {
        name: data.name.trim(),
        companyName: data.companyName?.trim() || null,
        phone: data.phone?.trim() || null,
        category: data.category?.trim() || null,
        notes: data.notes?.trim() || null,
        isActive: data.isActive !== undefined ? data.isActive : true
      }
    });

    revalidatePath('/admin/settlements');
    return { success: true, party: updated };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل تحديث البيانات' };
  }
}

export async function archiveFinancialPartyAction(id: string) {
  await requireAuth();

  try {
    await prisma.financialParty.update({
      where: { id },
      data: { isArchived: true, isActive: false }
    });

    revalidatePath('/admin/settlements');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل أرشفة الحساب' };
  }
}

// ====================================================================
// 3. RECORD SUPPLIER CREDIT PURCHASE (شراء بضاعة على الذمة)
// ====================================================================

export async function recordSupplierPurchaseAction(data: {
  partyId: string;
  totalAmountFils: number;
  immediatePaidFils?: number; // المبلغ المدفوع فوراً (إن وُجد)
  paymentSource?: 'CASHIER_DRAWER' | 'BANK_TRANSFER' | 'OWNER_PERSONAL';
  invoiceRef?: string;
  description: string;
  issueDate?: string;
  dueDate?: string;
  notes?: string;
  attachmentUrl?: string;
}) {
  const session = await requireAuth();

  if (!data.partyId) {
    return { success: false, error: 'يرجى اختيار المورد أو المندوب' };
  }
  if (!data.totalAmountFils || data.totalAmountFils <= 0) {
    return { success: false, error: 'قيمة الفاتورة يجب أن تكون أكبر من صفر' };
  }

  const cleanTotal = Math.round(data.totalAmountFils);
  const cleanPaid = Math.max(0, Math.min(cleanTotal, Math.round(data.immediatePaidFils || 0)));
  const cleanRemaining = cleanTotal - cleanPaid;

  const paymentSource = data.paymentSource || 'CASHIER_DRAWER';

  try {
    const result = await prisma.$transaction(async (tx) => {
      const party = await tx.financialParty.findUnique({
        where: { id: data.partyId }
      });
      if (!party) throw new Error('المورد غير موجود');

      // 1. If immediate payment is from CASHIER_DRAWER, ensure open shift exists
      let shiftId: string | null = null;
      let cashMovementId: string | null = null;

      if (cleanPaid > 0 && paymentSource === 'CASHIER_DRAWER') {
        const activeShift = await tx.shift.findFirst({
          where: { status: 'OPEN' },
          orderBy: { openedAt: 'desc' }
        });

        if (!activeShift) {
          throw new Error('لا يمكن صرف دفعة فورية من الصندوق لعدم وجود وردية كاشير مفتوحة حالياً.');
        }

        shiftId = activeShift.id;

        // Create CASH_OUT movement
        const cashMovement = await tx.cashMovement.create({
          data: {
            shiftId: activeShift.id,
            employeeId: session.employee.id,
            type: 'CASH_OUT',
            amountFils: cleanPaid,
            reason: `دفعة فورية لفاتورة شراء من المندوب: ${party.name} (${data.invoiceRef ? 'فاتورة #' + data.invoiceRef : 'شراء بضاعة'})`
          }
        });
        cashMovementId = cashMovement.id;
      }

      // 2. Create FinancialObligation
      const status = cleanRemaining === 0 ? 'PAID' : cleanPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
      const obligationNum = `PUR-${Date.now().toString().slice(-6)}`;

      const obligation = await tx.financialObligation.create({
        data: {
          obligationNumber: obligationNum,
          partyId: data.partyId,
          type: 'SUPPLIER_PURCHASE',
          description: data.description.trim() || 'شراء بضاعة على الذمة',
          invoiceRef: data.invoiceRef?.trim() || null,
          totalAmountFils: cleanTotal,
          paidAmountFils: cleanPaid,
          remainingFils: cleanRemaining,
          status,
          issueDate: data.issueDate ? new Date(data.issueDate) : new Date(),
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          attachmentUrl: data.attachmentUrl || null,
          notes: data.notes?.trim() || null,
          createdByEmployeeId: session.employee.id
        }
      });

      // 3. If immediate payment was made, create Payment and Allocation records
      if (cleanPaid > 0) {
        const paymentNum = `PAY-${Date.now().toString().slice(-6)}`;
        const payment = await tx.financialPayment.create({
          data: {
            paymentNumber: paymentNum,
            partyId: data.partyId,
            type: 'PAYMENT_OUT',
            amountFils: cleanPaid,
            paymentSource,
            shiftId,
            cashMovementId,
            receiptRef: data.invoiceRef ? `دفعة فورية - فاتورة ${data.invoiceRef}` : 'دفعة شراء فورية',
            notes: data.notes?.trim() || null,
            recordedByEmployeeId: session.employee.id
          }
        });

        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            obligationId: obligation.id,
            allocatedFils: cleanPaid
          }
        });
      }

      return { obligationId: obligation.id, remainingFils: cleanRemaining };
    });

    revalidatePath('/admin/settlements');
    revalidatePath('/pos/cashier');
    return { success: true, ...result };
  } catch (err: any) {
    console.error('Error recording supplier purchase:', err);
    return { success: false, error: err.message || 'فشل تسجيل عملية الشراء' };
  }
}

// ====================================================================
// 4. SETTLE SUPPLIER DEBT (تسديد ذمم الموردين والديون)
// ====================================================================

export async function recordFinancialPaymentAction(data: {
  partyId: string;
  obligationId?: string; // Optional: target specific obligation or FIFO
  amountFils: number;
  paymentSource: 'CASHIER_DRAWER' | 'BANK_TRANSFER' | 'OWNER_PERSONAL' | 'OTHER';
  receiptRef?: string;
  notes?: string;
}) {
  const session = await requireAuth();

  if (!data.partyId) return { success: false, error: 'يرجى اختيار المورد أو الجهة' };
  if (!data.amountFils || data.amountFils <= 0) return { success: false, error: 'مبلغ التسديد يجب أن يكون أكبر من صفر' };

  const cleanAmount = Math.round(data.amountFils);

  try {
    const res = await prisma.$transaction(async (tx) => {
      // 1. Fetch party with outstanding obligations
      const party = await tx.financialParty.findUnique({
        where: { id: data.partyId },
        include: {
          obligations: {
            where: {
              status: { in: ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE'] },
              remainingFils: { gt: 0 }
            },
            orderBy: { issueDate: 'asc' } // FIFO
          }
        }
      });

      if (!party) throw new Error('الجهة المالية غير موجودة');

      const totalRemaining = party.obligations.reduce((sum, o) => sum + o.remainingFils, 0);
      if (cleanAmount > totalRemaining) {
        throw new Error(`مبلغ التسديد (${(cleanAmount / 1000).toFixed(3)} د.أ) أكبر من إجمالي الرصيد المستحق الحالي (${(totalRemaining / 1000).toFixed(3)} د.أ)`);
      }

      // 2. Handle CASHIER_DRAWER cash-out
      let shiftId: string | null = null;
      let cashMovementId: string | null = null;

      if (data.paymentSource === 'CASHIER_DRAWER') {
        const activeShift = await tx.shift.findFirst({
          where: { status: 'OPEN' },
          orderBy: { openedAt: 'desc' }
        });

        if (!activeShift) {
          throw new Error('لا يمكن الصرف من صندوق الكاشير لعدم وجود وردية مفتوحة حالياً.');
        }

        shiftId = activeShift.id;

        const cashMovement = await tx.cashMovement.create({
          data: {
            shiftId: activeShift.id,
            employeeId: session.employee.id,
            type: 'CASH_OUT',
            amountFils: cleanAmount,
            reason: `تسديد ذمة: ${party.name} (${data.notes || 'تسديد نقدي من الصندوق'})`
          }
        });
        cashMovementId = cashMovement.id;
      }

      // 3. Create FinancialPayment
      const paymentNum = `PAY-${Date.now().toString().slice(-6)}`;
      const payment = await tx.financialPayment.create({
        data: {
          paymentNumber: paymentNum,
          partyId: data.partyId,
          type: 'PAYMENT_OUT',
          amountFils: cleanAmount,
          paymentSource: data.paymentSource,
          shiftId,
          cashMovementId,
          receiptRef: data.receiptRef?.trim() || null,
          notes: data.notes?.trim() || null,
          recordedByEmployeeId: session.employee.id
        }
      });

      // 4. Allocate payment to obligations
      let remainingToAllocate = cleanAmount;

      // If specific obligation targeted, prioritize it
      let targetObligations = [...party.obligations];
      if (data.obligationId) {
        const specific = targetObligations.find(o => o.id === data.obligationId);
        if (specific) {
          targetObligations = [specific, ...targetObligations.filter(o => o.id !== data.obligationId)];
        }
      }

      for (const ob of targetObligations) {
        if (remainingToAllocate <= 0) break;

        const allocation = Math.min(ob.remainingFils, remainingToAllocate);
        const newRemaining = ob.remainingFils - allocation;
        const newPaid = ob.paidAmountFils + allocation;
        const newStatus = newRemaining === 0 ? 'PAID' : 'PARTIALLY_PAID';

        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            obligationId: ob.id,
            allocatedFils: allocation
          }
        });

        await tx.financialObligation.update({
          where: { id: ob.id },
          data: {
            paidAmountFils: newPaid,
            remainingFils: newRemaining,
            status: newStatus
          }
        });

        remainingToAllocate -= allocation;
      }

      return { paymentId: payment.id, remainingBalance: totalRemaining - cleanAmount };
    });

    revalidatePath('/admin/settlements');
    revalidatePath('/pos/cashier');
    return { success: true, ...res };
  } catch (err: any) {
    console.error('Error recording payment:', err);
    return { success: false, error: err.message || 'فشل اعتماد عملية التسديد' };
  }
}

// ====================================================================
// 5. STORE DEBTS & OTHER OBLIGATIONS (ديون والتزامات المحل)
// ====================================================================

export async function recordStoreDebtAction(data: {
  partyName: string;
  category: 'إيجارات مستحقة' | 'فواتير خدمات' | 'قروض' | 'تجهيزات المحل' | 'مستحقات موظفين' | 'ديون لصاحب المحل' | 'أخرى' | string;
  amountFils: number;
  description: string;
  dueDate?: string;
  notes?: string;
}) {
  const session = await requireAuth();

  if (!data.partyName?.trim()) return { success: false, error: 'اسم الجهة أو المستفيد مطلوب' };
  if (!data.amountFils || data.amountFils <= 0) return { success: false, error: 'مبلغ الدين يجب أن يكون أكبر من صفر' };

  const cleanAmount = Math.round(data.amountFils);

  try {
    const res = await prisma.$transaction(async (tx) => {
      // Find or create creditor party
      let party = await tx.financialParty.findFirst({
        where: { name: data.partyName.trim(), type: 'CREDITOR' }
      });

      if (!party) {
        party = await tx.financialParty.create({
          data: {
            name: data.partyName.trim(),
            type: 'CREDITOR',
            category: data.category,
            notes: data.notes?.trim() || null
          }
        });
      }

      const debtNum = `DEBT-${Date.now().toString().slice(-6)}`;
      const obligation = await tx.financialObligation.create({
        data: {
          obligationNumber: debtNum,
          partyId: party.id,
          type: 'STORE_DEBT',
          description: data.description.trim() || data.category,
          totalAmountFils: cleanAmount,
          paidAmountFils: 0,
          remainingFils: cleanAmount,
          status: 'UNPAID',
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          notes: data.notes?.trim() || null,
          createdByEmployeeId: session.employee.id
        }
      });

      return obligation;
    });

    revalidatePath('/admin/settlements');
    return { success: true, obligation: res };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل تسجيل الدين' };
  }
}

// ====================================================================
// 6. STORE RECEIVABLES (المبالغ المستحقة لصالح المحل لدى الغير)
// ====================================================================

export async function recordStoreReceivableAction(data: {
  debtorName: string;
  phone?: string;
  amountFils: number;
  description: string;
  takenFromDrawer: boolean;
  dueDate?: string;
  notes?: string;
}) {
  const session = await requireAuth();

  if (!data.debtorName?.trim()) return { success: false, error: 'اسم المدين أو الشخص مطلوب' };
  if (!data.amountFils || data.amountFils <= 0) return { success: false, error: 'المبلغ المستحق يجب أن يكون أكبر من صفر' };

  const cleanAmount = Math.round(data.amountFils);

  try {
    const res = await prisma.$transaction(async (tx) => {
      // Find or create debtor party
      let party = await tx.financialParty.findFirst({
        where: { name: data.debtorName.trim(), type: 'DEBTOR' }
      });

      if (!party) {
        party = await tx.financialParty.create({
          data: {
            name: data.debtorName.trim(),
            phone: data.phone?.trim() || null,
            type: 'DEBTOR',
            category: 'ذمة لصالح المحل',
            notes: data.notes?.trim() || null
          }
        });
      }

      // If money was taken from cashier drawer, log CASH_OUT
      if (data.takenFromDrawer) {
        const activeShift = await tx.shift.findFirst({
          where: { status: 'OPEN' },
          orderBy: { openedAt: 'desc' }
        });

        if (!activeShift) {
          throw new Error('لا يمكن السحب من الصندوق لعدم وجود وردية كاشير مفتوحة حالياً.');
        }

        await tx.cashMovement.create({
          data: {
            shiftId: activeShift.id,
            employeeId: session.employee.id,
            type: 'CASH_OUT',
            amountFils: cleanAmount,
            reason: `سلفة/ذمة مستحقة لصالح المحل: ${data.debtorName} (${data.description})`
          }
        });
      }

      const recNum = `REC-${Date.now().toString().slice(-6)}`;
      const obligation = await tx.financialObligation.create({
        data: {
          obligationNumber: recNum,
          partyId: party.id,
          type: 'STORE_RECEIVABLE',
          description: data.description.trim() || 'مبلغ مستحق لصالح المحل',
          totalAmountFils: cleanAmount,
          paidAmountFils: 0,
          remainingFils: cleanAmount,
          status: 'UNPAID',
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          notes: data.notes?.trim() || null,
          createdByEmployeeId: session.employee.id
        }
      });

      return obligation;
    });

    revalidatePath('/admin/settlements');
    revalidatePath('/pos/cashier');
    return { success: true, obligation: res };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل تسجيل الذمة للمحل' };
  }
}

export async function collectStoreReceivableAction(data: {
  obligationId: string;
  amountFils: number;
  depositedInDrawer: boolean;
  notes?: string;
}) {
  const session = await requireAuth();

  if (!data.obligationId) return { success: false, error: 'يرجى تحديد الذمة المستحقة' };
  if (!data.amountFils || data.amountFils <= 0) return { success: false, error: 'مبلغ التحصيل يجب أن يكون أكبر من صفر' };

  const cleanAmount = Math.round(data.amountFils);

  try {
    const res = await prisma.$transaction(async (tx) => {
      const obligation = await tx.financialObligation.findUnique({
        where: { id: data.obligationId },
        include: { party: true }
      });

      if (!obligation) throw new Error('الذمة غير موجودة');
      if (cleanAmount > obligation.remainingFils) {
        throw new Error(`المبلغ المحصل (${(cleanAmount / 1000).toFixed(3)} د.أ) أكبر من المتبقي (${(obligation.remainingFils / 1000).toFixed(3)} د.أ)`);
      }

      let shiftId: string | null = null;
      let cashMovementId: string | null = null;

      // If deposited into drawer, record CASH_IN
      if (data.depositedInDrawer) {
        const activeShift = await tx.shift.findFirst({
          where: { status: 'OPEN' },
          orderBy: { openedAt: 'desc' }
        });

        if (!activeShift) {
          throw new Error('لا يمكن إيداع التحصيل في الصندوق لعدم وجود وردية كاشير مفتوحة حالياً.');
        }

        shiftId = activeShift.id;

        const cashMovement = await tx.cashMovement.create({
          data: {
            shiftId: activeShift.id,
            employeeId: session.employee.id,
            type: 'CASH_IN',
            amountFils: cleanAmount,
            reason: `تحصيل ذمة لصالح المحل من: ${obligation.party.name} (${data.notes || 'تحصيل نقدي'})`
          }
        });
        cashMovementId = cashMovement.id;
      }

      // Create FinancialPayment (RECEIPT_IN)
      const payNum = `RCP-${Date.now().toString().slice(-6)}`;
      const payment = await tx.financialPayment.create({
        data: {
          paymentNumber: payNum,
          partyId: obligation.partyId,
          type: 'RECEIPT_IN',
          amountFils: cleanAmount,
          paymentSource: data.depositedInDrawer ? 'CASHIER_DRAWER' : 'BANK_TRANSFER',
          shiftId,
          cashMovementId,
          notes: data.notes?.trim() || null,
          recordedByEmployeeId: session.employee.id
        }
      });

      // Update obligation
      const newRemaining = obligation.remainingFils - cleanAmount;
      const newPaid = obligation.paidAmountFils + cleanAmount;
      const newStatus = newRemaining === 0 ? 'PAID' : 'PARTIALLY_PAID';

      await tx.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          obligationId: obligation.id,
          allocatedFils: cleanAmount
        }
      });

      await tx.financialObligation.update({
        where: { id: obligation.id },
        data: {
          paidAmountFils: newPaid,
          remainingFils: newRemaining,
          status: newStatus
        }
      });

      return { paymentId: payment.id, remainingFils: newRemaining };
    });

    revalidatePath('/admin/settlements');
    revalidatePath('/pos/cashier');
    return { success: true, ...res };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل تسجيل التحصيل' };
  }
}

// ====================================================================
// 7. PARTY STATEMENT FOR REPORT & PDF (كشف حساب المندوب/الجهة)
// ====================================================================

export async function getPartyStatementAction(
  partyId: string,
  fromDate?: string,
  toDate?: string
): Promise<PartyStatementData | null> {
  await requireAuth();

  const party = await prisma.financialParty.findUnique({
    where: { id: partyId }
  });

  if (!party) return null;

  const from = fromDate ? new Date(fromDate) : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const to = toDate ? new Date(toDate) : new Date();

  // All obligations and payments up to toDate
  const allObligations = await prisma.financialObligation.findMany({
    where: {
      partyId,
      status: { not: 'CANCELLED' },
      issueDate: { lte: to }
    },
    orderBy: { issueDate: 'asc' }
  });

  const allPayments = await prisma.financialPayment.findMany({
    where: {
      partyId,
      paidAt: { lte: to }
    },
    orderBy: { paidAt: 'asc' }
  });

  // Calculate opening balance before `from` date
  let openingBalanceFils = party.openingDebtFils;

  const priorObligations = allObligations.filter(o => o.issueDate < from && o.type !== 'OPENING_BALANCE');
  const priorPayments = allPayments.filter(p => p.paidAt < from);

  for (const o of priorObligations) {
    openingBalanceFils += o.totalAmountFils;
  }
  for (const p of priorPayments) {
    if (p.type === 'PAYMENT_OUT') {
      openingBalanceFils -= p.amountFils;
    } else {
      openingBalanceFils += p.amountFils;
    }
  }

  // Movements within period
  const periodObligations = allObligations.filter(o => o.issueDate >= from && o.issueDate <= to);
  const periodPayments = allPayments.filter(p => p.paidAt >= from && p.paidAt <= to);

  const rawEvents: Array<{
    date: Date;
    type: PartyStatementItem['type'];
    reference: string;
    description: string;
    debitFils: number;
    creditFils: number;
    paymentSource?: string | null;
  }> = [];

  for (const o of periodObligations) {
    if (o.type === 'OPENING_BALANCE') continue; // Handled in opening balance
    rawEvents.push({
      date: o.issueDate,
      type: o.type === 'STORE_RECEIVABLE' ? 'RECEIVABLE' : 'PURCHASE',
      reference: o.invoiceRef ? `فاتورة #${o.invoiceRef}` : o.obligationNumber,
      description: o.description,
      debitFils: o.totalAmountFils,
      creditFils: 0
    });
  }

  for (const p of periodPayments) {
    rawEvents.push({
      date: p.paidAt,
      type: p.type === 'PAYMENT_OUT' ? 'PAYMENT' : 'RECEIPT',
      reference: p.paymentNumber,
      description: p.notes || (p.type === 'PAYMENT_OUT' ? 'تسديد دفعة' : 'تحصيل دفعة'),
      debitFils: 0,
      creditFils: p.amountFils,
      paymentSource: p.paymentSource
    });
  }

  // Sort chronological
  rawEvents.sort((a, b) => a.date.getTime() - b.date.getTime());

  let runningBalance = openingBalanceFils;
  let totalPurchasesFils = 0;
  let totalPaymentsFils = 0;

  const items: PartyStatementItem[] = rawEvents.map(e => {
    runningBalance += e.debitFils - e.creditFils;
    totalPurchasesFils += e.debitFils;
    totalPaymentsFils += e.creditFils;

    return {
      date: e.date.toISOString().split('T')[0],
      type: e.type,
      reference: e.reference,
      description: e.description,
      debitFils: e.debitFils,
      creditFils: e.creditFils,
      runningBalanceFils: runningBalance,
      paymentSource: e.paymentSource
    };
  });

  return {
    party: {
      id: party.id,
      name: party.name,
      companyName: party.companyName,
      phone: party.phone,
      type: party.type,
      category: party.category,
      openingDebtFils: party.openingDebtFils
    },
    fromDate: from.toISOString().split('T')[0],
    toDate: to.toISOString().split('T')[0],
    openingBalanceFils,
    totalPurchasesFils,
    totalPaymentsFils,
    closingBalanceFils: runningBalance,
    items
  };
}

// ====================================================================
// 8. REVERSE ADJUSTMENT (عملية عكسية / تصحيح / إرجاع بضاعة)
// ====================================================================

export async function recordFinancialAdjustmentAction(data: {
  obligationId: string;
  adjustmentType: 'RETURN_GOODS' | 'DISCOUNT_RECEIVED' | 'CORRECTION';
  amountFils: number;
  reason: string;
}) {
  const session = await requireAuth();

  if (!data.obligationId) return { success: false, error: 'رقم الفاتورة أو الذمة مطلوب' };
  if (!data.amountFils || data.amountFils <= 0) return { success: false, error: 'قيمة التعديل يجب أن تكون أكبر من صفر' };
  if (!data.reason?.trim()) return { success: false, error: 'سبب التعديل إلزامي للتدقيق المالي' };

  const cleanAmount = Math.round(data.amountFils);

  try {
    const res = await prisma.$transaction(async (tx) => {
      const obligation = await tx.financialObligation.findUnique({
        where: { id: data.obligationId }
      });

      if (!obligation) throw new Error('الذمة غير موجودة');
      if (cleanAmount > obligation.remainingFils) {
        throw new Error(`قيمة التعديل (${(cleanAmount / 1000).toFixed(3)} د.أ) تتجاوز الرصيد المتبقي بالفاتورة (${(obligation.remainingFils / 1000).toFixed(3)} د.أ)`);
      }

      await tx.financialAdjustment.create({
        data: {
          obligationId: obligation.id,
          adjustmentType: data.adjustmentType,
          amountFils: cleanAmount,
          reason: data.reason.trim(),
          employeeId: session.employee.id
        }
      });

      const newRemaining = obligation.remainingFils - cleanAmount;
      const newStatus = newRemaining === 0 ? 'PAID' : obligation.status;

      await tx.financialObligation.update({
        where: { id: obligation.id },
        data: {
          remainingFils: newRemaining,
          status: newStatus
        }
      });

      return { remainingFils: newRemaining };
    });

    revalidatePath('/admin/settlements');
    return { success: true, ...res };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل تسجيل التعديل العكسي' };
  }
}

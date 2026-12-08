import { beforeEach, describe, expect, it, vi } from 'vitest';

// الاختبار يستخدم src/lib/dal.ts الحقيقي؛ المزيف هو الجلسة وقاعدة البيانات فقط.
const state = vi.hoisted(() => ({
  session: null as any,
  permissions: [] as string[],
  dbCalls: [] as string[],
}));

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth', () => ({
  getCurrentSession: vi.fn(async () => state.session),
  getOrCreateResilientCashierSession: vi.fn(),
}));
vi.mock('@/lib/db', () => {
  const model = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, method: string) => async () => {
          state.dbCalls.push(`${name}.${method}`);
          if (name === 'employee') {
            return {
              role: { permissions: state.permissions.map((action) => ({ permission: { action } })) },
              permissions: [],
            };
          }
          if (name === 'siteSettings' && method === 'findUnique') return null;
          return method === 'findMany' ? [] : null;
        },
      },
    );
  return { prisma: new Proxy({}, { get: (_t, name: string) => model(name) }) };
});

import * as settlements from '@/actions/settlements';

const sessionFor = (role: string) => ({
  id: 's1',
  employeeId: `emp-${role}`,
  employee: { id: `emp-${role}`, name: role, role: { name: role } },
});

type Access = 'pos' | 'finance' | 'products' | 'settings' | 'admin';

/** كل دالة مصدّرة: مستوى الصلاحية المطلوب واستدعاء نموذجي لها. */
const ACTIONS: Record<string, { access: Access; call: () => Promise<unknown> }> = {
  getSettlementsDashboardData: { access: 'pos', call: () => settlements.getSettlementsDashboardData() },
  recordCashierDrawerExpense: { access: 'pos', call: () => settlements.recordCashierDrawerExpense({ amountFils: 1000, reason: 'x' }) },
  recordPOSSaleGoodsMovements: { access: 'pos', call: () => settlements.recordPOSSaleGoodsMovements('R-1', [{ name: 'x', sku: 'S', quantity: 1 }], 'c') },
  createCourierBatchAction: { access: 'pos', call: () => settlements.createCourierBatchAction({ batchNumber: 'B1', courierName: 'c', orderIds: ['o1'] }) },
  updateCourierBatchStatusAction: { access: 'pos', call: () => settlements.updateCourierBatchStatusAction({ batchId: 'b', newStatus: 'DELIVERED' }) },
  cancelOrderInCourierBatchAction: { access: 'pos', call: () => settlements.cancelOrderInCourierBatchAction({ batchId: 'b', orderId: 'o', storeBearsDeliveryCost: false }) },
  cancelMultipleOrdersInCourierBatchAction: { access: 'pos', call: () => settlements.cancelMultipleOrdersInCourierBatchAction({ batchId: 'b', cancelledOrders: [] }) },
  getCourierCompaniesAction: { access: 'pos', call: () => settlements.getCourierCompaniesAction() },

  recordDeliveryRemittancePayment: { access: 'finance', call: () => settlements.recordDeliveryRemittancePayment({ amountFils: 1000, receiptRef: 'r' }) },
  settleSingleDeliveryOrderAction: { access: 'finance', call: () => settlements.settleSingleDeliveryOrderAction('o') },
  reconcileCashDrawerSession: { access: 'finance', call: () => settlements.reconcileCashDrawerSession({ countedFils: 1000, cashierName: 'c' }) },
  recordNewPurchaseInvoice: { access: 'finance', call: () => settlements.recordNewPurchaseInvoice({ supplierName: 's', invoiceNumber: 'i', paymentStatus: 'PAID', paidAmountFils: 1, items: [{ sku: 'S', name: 'n', quantity: 1, unitCostFils: 1 }] }) },
  recordNewOperatingExpense: { access: 'finance', call: () => settlements.recordNewOperatingExpense({ category: 'c', amountFils: 1000, beneficiary: 'b', paymentMethod: 'CASH' }) },
  addOperatingExpenseAction: { access: 'finance', call: () => settlements.addOperatingExpenseAction({ category: 'c', amountFils: 1000, beneficiary: 'b', paymentMethod: 'CASH' }) },
  deleteOperatingExpenseAction: { access: 'finance', call: () => settlements.deleteOperatingExpenseAction('e') },
  updateBatchOrderDeliveryStatusAction: { access: 'finance', call: () => settlements.updateBatchOrderDeliveryStatusAction({ batchId: 'b', orderId: 'o', newStatus: 'DELIVERED' }) },
  recordCourierBatchRemittancePaymentAction: { access: 'finance', call: () => settlements.recordCourierBatchRemittancePaymentAction({ batchId: 'b', amountFils: 1000, receiptRef: 'r' }) },

  startNewAuditSession: { access: 'products', call: () => settlements.startNewAuditSession() },
  recordAuditItemCount: { access: 'products', call: () => settlements.recordAuditItemCount({ sessionId: 's', itemId: 'i', countedStock: 1 }) },
  requestAuditApproval: { access: 'products', call: () => settlements.requestAuditApproval('s') },
  toggleProductVisibilityAction: { access: 'products', call: () => settlements.toggleProductVisibilityAction('p', false) },

  setDefaultCourierCompanyAction: { access: 'settings', call: () => settlements.setDefaultCourierCompanyAction('comp-shibli') },
  saveCourierCompanyAction: { access: 'settings', call: () => settlements.saveCourierCompanyAction({ name: 'n', phone: '1', type: 'COMPANY' }) },
  toggleCourierCompanyStatusAction: { access: 'settings', call: () => settlements.toggleCourierCompanyStatusAction('comp-shibli') },
  deleteCourierCompanyAction: { access: 'settings', call: () => settlements.deleteCourierCompanyAction('comp-shibli') },

  approveAndCommitAuditSession: { access: 'admin', call: () => settlements.approveAndCommitAuditSession('s') },
};

const entries = Object.entries(ACTIONS);
const posActions = entries.filter(([, a]) => a.access === 'pos');
const managementActions = entries.filter(([, a]) => a.access !== 'pos');

/** 'denied' عند الرفض (رمي خطأ أو إعادة توجيه أو نتيجة فاشلة بسبب الصلاحية). */
async function attempt(call: () => Promise<unknown>): Promise<'denied' | 'allowed'> {
  const isDenial = (text: string) => /NEXT_REDIRECT|غير مصرح|Unauthorized/.test(text);
  try {
    const result: any = await call();
    return isDenial(String(result?.error ?? '')) ? 'denied' : 'allowed';
  } catch (error: any) {
    if (isDenial(`${error?.digest ?? ''} ${error?.message ?? ''}`)) return 'denied';
    throw error;
  }
}

const dataCalls = () => state.dbCalls.filter((c) => !c.startsWith('employee.'));

beforeEach(() => {
  state.session = null;
  state.permissions = [];
  state.dbCalls = [];
});

describe('settlements.ts authorization', () => {
  it('covers every exported action', () => {
    expect(Object.keys(ACTIONS).sort()).toEqual(Object.keys(settlements).sort());
  });

  it.each(entries)('%s rejects a visitor with no session before touching data', async (_name, action) => {
    expect(await attempt(action.call)).toBe('denied');
    expect(dataCalls()).toEqual([]);
  });

  it.each(managementActions)('%s rejects a cashier before touching data', async (_name, action) => {
    state.session = sessionFor('CASHIER');
    expect(await attempt(action.call)).toBe('denied');
    expect(dataCalls()).toEqual([]);
  });

  it.each(posActions)('%s stays available to a cashier', async (_name, action) => {
    state.session = sessionFor('CASHIER');
    expect(await attempt(action.call)).toBe('allowed');
  });

  it.each(entries)('%s is available to an admin', async (_name, action) => {
    state.session = sessionFor('ADMIN');
    expect(await attempt(action.call)).toBe('allowed');
  });

  it.each(managementActions)('%s rejects a custom staff role that only has pos:access', async (_name, action) => {
    state.session = sessionFor('STAFF');
    state.permissions = ['pos:access'];
    expect(await attempt(action.call)).toBe('denied');
    expect(dataCalls()).toEqual([]);
  });

  it('hides financial sections from a cashier but keeps what the delivery screen needs', async () => {
    state.session = sessionFor('ADMIN');
    await settlements.recordNewOperatingExpense({ category: 'c', amountFils: 5000, beneficiary: 'b', paymentMethod: 'CASH' });
    await settlements.recordNewPurchaseInvoice({ supplierName: 's', invoiceNumber: 'i', paymentStatus: 'PAID', paidAmountFils: 1, items: [{ sku: 'S', name: 'n', quantity: 1, unitCostFils: 700 }] });
    const admin = await settlements.getSettlementsDashboardData();
    expect(admin.purchaseInvoices.length).toBeGreaterThan(0);

    state.session = sessionFor('CASHIER');
    const cashier = await settlements.getSettlementsDashboardData('ONLINE');

    for (const key of ['inventory', 'cashSales', 'onlineOrders', 'cashExpenses', 'invoices', 'auditSessions', 'goodsMovements', 'cashDrawerSettlements', 'bankSettlements', 'purchaseInvoices', 'operatingExpenses'] as const) {
      expect(cashier[key], key).toEqual([]);
    }
    expect(Object.values(cashier.kpis).every((v) => v === 0)).toBe(true);
    expect(Object.values(cashier.pnlReport).every((v) => v === 0)).toBe(true);
    expect(cashier.courierCompanies.length).toBeGreaterThan(0);
    expect(cashier.deliverySettlement).toBeDefined();
  });
});

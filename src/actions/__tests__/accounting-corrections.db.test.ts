// End-to-end check of cost correction, returns and invoice deletion against a real,
// DISPOSABLE PostgreSQL. Skipped unless ACCOUNTING_TEST_DB points at localhost:
//   ACCOUNTING_TEST_DB=postgresql://postgres@127.0.0.1:55439/acct npx vitest run accounting-corrections
// The database must already have the Prisma schema; every table used is emptied.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

const url = process.env.ACCOUNTING_TEST_DB || '';
const isLocal = /@(127\.0\.0\.1|localhost)[:/]/.test(url);
if (isLocal) {
  // Set before db.ts loads .env.local, which never overrides existing variables.
  process.env.DATABASE_URL = url;
  process.env.DIRECT_URL = url;
  process.env.TEST_DATABASE_URL = url;
}

const auth = vi.hoisted(() => ({ session: null as any, admin: true }));

vi.mock('@/lib/dal', () => ({
  requirePermission: vi.fn(async () => auth.session),
  requireAdmin: vi.fn(async () => {
    if (!auth.admin) throw new Error('NOT_ADMIN');
    return auth.session;
  }),
}));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(async () => true) }));
vi.mock('@/lib/promotions-server', () => ({ loadActivePromotions: vi.fn(async () => []) }));
vi.mock('@/actions/settlements', () => ({ recordPOSSaleGoodsMovements: vi.fn(async () => {}) }));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

describe.skipIf(!isLocal)('accounting corrections on a real database', () => {
  let prisma: any;
  let pos: typeof import('../pos');
  let admin: typeof import('../admin-accounting');
  let variantId: string;

  const wipe = async () => {
    for (const model of ['returnItem', 'return', 'payment', 'invoice', 'saleItem', 'sale', 'cashMovement', 'shift', 'inventoryMovement', 'auditLog', 'productVariant', 'product', 'category', 'employee', 'role']) {
      await prisma[model].deleteMany({});
    }
  };

  beforeAll(async () => {
    prisma = (await import('@/lib/db')).prisma;
    pos = await import('../pos');
    admin = await import('../admin-accounting');
    await wipe();
    const role = await prisma.role.create({ data: { name: 'ADMIN' } });
    const employee = await prisma.employee.create({ data: { email: 'a@test.local', name: 'مدير', passwordHash: 'x', roleId: role.id } });
    auth.session = { id: 's', employeeId: employee.id, employee: { ...employee, role } };
    const category = await prisma.category.create({ data: { slug: 'c', name: 'مكياج' } });
    const product = await prisma.product.create({ data: { slug: 'p', nameAr: 'أحمر شفاه', nameEn: 'Lipstick', sku: 'P1', categoryId: category.id } });
    const variant = await prisma.productVariant.create({
      data: { productId: product.id, size: 'Standard', sku: 'V1', price: 10000, costPrice: 5500, usesGlobalPricing: false },
    });
    variantId = variant.id;
    await prisma.shift.create({ data: { employeeId: employee.id, openingCashFils: 50000, terminalId: 'T1' } });
  });

  afterAll(async () => {
    if (prisma) await wipe();
  });

  const sell = async (quantity: number, paymentMethod = 'CASH', idempotencyKey?: string) => {
    const res = await pos.processPOSCheckout({
      items: [{ variantId, sku: 'V1', quantity }],
      paymentMethod,
      customerName: paymentMethod === 'CREDIT' ? 'زبونة آجل' : undefined,
      idempotencyKey,
    });
    expect(res.error).toBeUndefined();
    return res;
  };
  const totals = async () => {
    const { records } = await admin.getProfitData();
    const lines = records.flatMap((r) => r.lines);
    return {
      revenue: lines.reduce((a, l) => a + l.revenueFils, 0),
      cost: lines.reduce((a, l) => a + l.costFils, 0),
    };
  };
  const currentShift = () => prisma.shift.findFirst({ orderBy: { openedAt: 'desc' } });
  const remove = (res: any) => admin.deleteInvoiceAction({ id: `inv-${res.saleId}`, number: res.invoiceNumber });

  it('applies a corrected cost to past sales without touching prices', async () => {
    await sell(3, 'CASH', 'key-first');
    expect(await totals()).toEqual({ revenue: 30000, cost: 16500 });

    const res = await admin.updateVariantCostAction({ variantId, costFils: 3000 });
    expect(res).toMatchObject({ success: true, saleLines: 1 });
    expect(await totals()).toEqual({ revenue: 30000, cost: 9000 });
    const item = await prisma.saleItem.findFirst();
    expect(item).toMatchObject({ unitPrice: 10000, total: 30000, costPrice: 3000 });
    expect(await prisma.auditLog.count({ where: { action: 'COST_UPDATED_RETROACTIVE' } })).toBe(1);
  });

  it('records a partial then a full return and keeps every figure consistent', async () => {
    const sale = await prisma.sale.findFirst();
    const first = await pos.processPOSReturn({ saleReference: sale.reference, items: [{ variantId, quantity: 1, amount: 0 }], refundMethod: 'CASH', returnMode: 'MODIFY_INVOICE' });
    expect(first).toMatchObject({ success: true, refundAmountFils: 10000, newTotalFils: 20000 });

    let history = await pos.getPOSSalesHistory();
    let row = history.sales.find((s: any) => s.id === sale.id) as any;
    expect(row).toMatchObject({ total: 20000, itemsCount: 2, isModified: true });
    expect(row.notes).toContain('مرتجع جزئي');
    expect(row.invoiceNumber).toContain('-MOD');
    expect(await totals()).toEqual({ revenue: 20000, cost: 6000 });

    const second = await pos.processPOSReturn({ saleReference: sale.reference, items: [{ variantId, quantity: 2, amount: 0 }], refundMethod: 'CASH' });
    expect(second).toMatchObject({ success: true, refundAmountFils: 20000 });
    expect(await prisma.sale.findFirst()).toMatchObject({ status: 'REFUNDED', total: 30000 });
    history = await pos.getPOSSalesHistory();
    row = history.sales.find((s: any) => s.id === sale.id) as any;
    expect(row).toMatchObject({ total: 0, isRefunded: true });
    expect(await totals()).toEqual({ revenue: 0, cost: 0 });

    const again = await pos.processPOSReturn({ saleReference: sale.reference, items: [{ variantId, quantity: 1, amount: 0 }], refundMethod: 'CASH' });
    expect(again.success).toBe(false);
  });

  it('closes the shift with cash in and cash refunds counted once', async () => {
    await sell(2, 'CASH');
    const closed = await pos.closeShift(70000);
    expect(closed.success).toBe(true);
    // 50 opening + (30 + 20) received - 30 refunded
    expect(await currentShift()).toMatchObject({ expectedCashFils: 70000, refundFils: 30000, varianceFils: 0 });
  });

  it('deletes an invoice, its returns and its cash from the closed shift', async () => {
    const refunded = await prisma.sale.findFirst({ where: { status: 'REFUNDED' }, include: { invoice: true } });
    const res = await admin.deleteInvoiceAction({ id: refunded.invoice.id, number: refunded.invoice.number });
    expect(res.success).toBe(true);
    expect(await prisma.return.count()).toBe(0);
    expect(await prisma.sale.count()).toBe(1);
    // +30 received and -30 refunded both disappear.
    expect(await currentShift()).toMatchObject({ expectedCashFils: 70000, refundFils: 0 });

    const kept = await prisma.sale.findFirst({ include: { invoice: true } });
    expect((await remove({ saleId: kept.id, invoiceNumber: kept.invoice.number })).success).toBe(true);
    expect(await currentShift()).toMatchObject({ expectedCashFils: 50000, varianceFils: 20000 });
    for (const model of ['sale', 'saleItem', 'payment', 'invoice', 'inventoryMovement']) {
      expect(await prisma[model].count()).toBe(0);
    }
    expect(await prisma.auditLog.count({ where: { action: 'SALE_DELETED' } })).toBe(2);
    expect(await totals()).toEqual({ revenue: 0, cost: 0 });
  });

  it('tells the cashier which invoices were deleted', async () => {
    const res = await sell(1);
    expect((await remove(res)).success).toBe(true);
    const history: any = await pos.getPOSSalesHistory({});
    expect(history.deletedSaleKeys).toContain(res.reference);
  });

  it('does not let an offline retry bring a deleted invoice back', async () => {
    const retry: any = await pos.processPOSCheckout({ items: [{ variantId, sku: 'V1', quantity: 3 }], paymentMethod: 'CASH', idempotencyKey: 'key-first' });
    // Same server instance answers from memory unless the deletion purged it.
    expect(retry).toMatchObject({ success: false, conflict: true });
    expect(await prisma.sale.count()).toBe(0);
  });

  it('cancels debt, not cash, when an unpaid invoice is returned', async () => {
    const res = await sell(2, 'CREDIT');
    const ret = await pos.processPOSReturn({ saleReference: res.reference!, items: [{ variantId, quantity: 1, amount: 0 }], refundMethod: 'CASH' });
    expect(ret.success).toBe(true);
    expect(await prisma.return.findFirst()).toMatchObject({ refundMethod: 'CREDIT', totalAmount: 10000 });
    const [debt] = await pos.getAllCreditSales();
    expect(debt).toMatchObject({ remainingAmount: 10000 });

    expect((await pos.settleCustomerCreditDebt({ customerIdentifier: res.saleId!, amountFils: 10000, settlementMethod: 'CASH' })).success).toBe(true);
    expect(await prisma.invoice.findFirst()).toMatchObject({ paymentStatus: 'PAID', cashAppliedFils: 10000 });
  });

  it('is closed to non-admins', async () => {
    auth.admin = false;
    await expect(admin.deleteInvoiceAction({ id: 'x', number: 'x' })).rejects.toThrow('NOT_ADMIN');
    await expect(admin.updateVariantCostAction({ variantId, costFils: 1 })).rejects.toThrow('NOT_ADMIN');
    await expect(admin.getProfitData()).rejects.toThrow('NOT_ADMIN');
    auth.admin = true;
  });
});

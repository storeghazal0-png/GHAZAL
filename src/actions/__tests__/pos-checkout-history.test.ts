import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockTx = {
  productVariant: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
  },
  sale: {
    create: vi.fn(),
  },
  invoice: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
  },
  inventoryMovement: {
    createMany: vi.fn(),
  },
  $executeRawUnsafe: vi.fn(),
  $queryRaw: vi.fn(),
};

vi.mock('@/lib/db', () => ({
  prisma: {
    sale: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    shift: {
      findFirst: vi.fn(),
    },
    siteSettings: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    employee: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    globalPricingSettings: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(async (cb: any) => cb(mockTx)),
  },
}));

vi.mock('@/lib/dal', () => ({
  requirePermission: vi.fn(async () => ({
    id: 'sess-1',
    employeeId: '85136564-c467-4a39-9412-bc545f45f9f1',
    employee: {
      id: '85136564-c467-4a39-9412-bc545f45f9f1',
      name: 'عمر الكاشير',
      email: 'cashier@ghazal.jo',
      role: { name: 'CASHIER' },
    },
  })),
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(async () => true),
}));

vi.mock('@/lib/promotions-server', () => ({
  loadActivePromotions: vi.fn(async () => []),
}));

vi.mock('@/actions/settlements', () => ({
  recordPOSSaleGoodsMovements: vi.fn(async () => {}),
}));

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers({ 'x-forwarded-for': '127.0.0.1' })),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

import { prisma } from '@/lib/db';
import { checkRateLimit } from '@/lib/rate-limit';
import { getPOSSalesHistory, processPOSCheckout } from '@/actions/pos';

describe('POS Checkout Persistence & Invoice History', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (Array.isArray((globalThis as any).__ghazal_pos_sales_log)) {
      (globalThis as any).__ghazal_pos_sales_log.length = 0;
    } else {
      (globalThis as any).__ghazal_pos_sales_log = [];
    }
    (prisma.sale.findUnique as any).mockResolvedValue(null);
    (prisma.shift.findFirst as any).mockResolvedValue(null);
    (prisma.siteSettings.findUnique as any).mockResolvedValue(null);
    (prisma.employee.findUnique as any).mockResolvedValue({
      id: '85136564-c467-4a39-9412-bc545f45f9f1',
      name: 'عمر الكاشير',
      email: 'cashier@ghazal.jo',
      role: { name: 'CASHIER' },
    });
    (prisma.globalPricingSettings.findUnique as any).mockResolvedValue({
      id: '1',
      taxEnabled: false,
      taxRate: 0,
      pricesIncludeTax: true,
    });
    mockTx.productVariant.findMany.mockResolvedValue([
      {
        id: 'var-1',
        sku: 'SKU-1',
        size: 'Standard',
        shade: '01 Rose',
        price: 5000,
        costPrice: 2500,
        usesGlobalPricing: false,
        isActive: true,
        productId: 'prod-1',
        product: { id: 'prod-1', nameAr: 'روج غزل', slug: 'ghazal-lip', sku: 'SKU-1' },
      },
    ]);
    mockTx.sale.create.mockResolvedValue({
      id: 'sale-db-1',
      reference: 'POS-TEST-001',
    });
    mockTx.$executeRawUnsafe.mockResolvedValue(0);
    mockTx.$queryRaw.mockResolvedValue([{ value: 1000 }]);
    mockTx.invoice.findUnique.mockResolvedValue(null);
    mockTx.invoice.create.mockResolvedValue({ id: 'inv-db-1', number: '1000' });
    mockTx.auditLog.create.mockResolvedValue({ id: 'aud-1' });
    mockTx.inventoryMovement.createMany.mockResolvedValue({ count: 1 });
  });

  it('persists sale + sequential invoice in PostgreSQL via batched queries and uses 300/hr rate limit', async () => {
    const res = await processPOSCheckout({
      idempotencyKey: 'KEY-1',
      items: [{ variantId: 'var-1', sku: 'SKU-1', quantity: 2 }],
      customerName: 'عميل نقدي',
      paymentMethod: 'CASH',
      amountTendered: 10000,
    });

    expect(checkRateLimit).toHaveBeenCalledWith('pos_checkout_127.0.0.1', 'pos_checkout', 300, 60);
    expect(res.success).toBe(true);
    expect(res.invoiceNumber).toBe('1000');
    expect(res.total).toBe(10000);
    expect(mockTx.productVariant.findMany).toHaveBeenCalledTimes(1);
    expect(mockTx.inventoryMovement.createMany).toHaveBeenCalledTimes(1);
    expect(mockTx.invoice.create).toHaveBeenCalledTimes(1);
  });

  it('returns isNetworkTimeout=true when DB fails instead of fabricating a fake persisted invoice', async () => {
    (prisma.$transaction as any).mockRejectedValueOnce(new Error('Connection terminated unexpectedly'));

    const res: any = await processPOSCheckout({
      idempotencyKey: 'KEY-DB-DOWN',
      items: [{ variantId: 'var-1', sku: 'SKU-1', quantity: 1 }],
      customerName: 'عميل نقدي',
      paymentMethod: 'CASH',
      amountTendered: 5000,
    });

    expect(res.success).toBe(false);
    expect(res.isNetworkTimeout).toBe(true);
  });

  it('queries getPOSSalesHistory using Jordan +03:00 day boundaries', async () => {
    (prisma.sale.findMany as any).mockResolvedValue([
      {
        id: 'sale-db-1',
        reference: 'POS-1',
        customerName: 'عميل نقدي',
        subtotal: 5000,
        discount: 0,
        tax: 0,
        total: 5000,
        status: 'COMPLETED',
        sellerNameSnapshot: 'عمر الكاشير',
        employeeId: '85136564-c467-4a39-9412-bc545f45f9f1',
        employee: { id: '85136564-c467-4a39-9412-bc545f45f9f1', name: 'عمر الكاشير' },
        createdAt: new Date('2026-12-06T22:30:00.000Z'), // 2026-12-07 01:30 AM Jordan time
        completedAt: new Date('2026-12-06T22:30:00.000Z'),
        invoice: { number: '1000' },
        payments: [{ method: 'CASH', terminalRef: null }],
        items: [{ name: 'روج غزل', size: '01 Rose', quantity: 1, unitPrice: 5000, total: 5000 }],
      },
    ]);
    (prisma.employee.findMany as any).mockResolvedValue([{ id: '85136564-c467-4a39-9412-bc545f45f9f1', name: 'عمر الكاشير' }]);

    const history = await getPOSSalesHistory({ date: '2026-12-07' });

    expect(history.success).toBe(true);
    expect(history.sales).toHaveLength(1);
    expect(history.sales[0].invoiceNumber).toBe('1000');

    const callWhere = (prisma.sale.findMany as any).mock.calls[0][0].where;
    expect(callWhere.createdAt.gte.toISOString()).toBe('2026-12-06T21:00:00.000Z');
    expect(callWhere.createdAt.lte.toISOString()).toBe('2026-12-07T20:59:59.999Z');
  });
});

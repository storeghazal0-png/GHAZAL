import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockRequireSuperAdmin,
  mockRevalidatePath,
  mockPrisma,
  mockSiteSettingsStore,
  deleteCounts,
} = vi.hoisted(() => {
  const store = new Map<string, string>();
  const counts: Record<string, number> = {
    orderStatusHistory: 5,
    orderItem: 4,
    returnItem: 1,
    return: 1,
    payment: 3,
    invoice: 3,
    saleItem: 6,
    sale: 3,
    order: 2,
    heldSale: 1,
    paymentAllocation: 1,
    financialAdjustment: 1,
    financialPayment: 1,
    financialObligation: 2,
    financialParty: 2,
    cashMovement: 1,
    shift: 1,
    inventoryMovement: 7,
    stockAdjustment: 1,
    inventoryCountAudit: 4,
    inventoryCountItem: 2,
    inventoryCount: 1,
    auditLog: 5,
    loginAttempt: 2,
    rateLimitEvent: 3,
    systemUsageAlert: 1,
    systemUsageSnapshot: 2,
  };

  const makeModel = (key: string) => ({
    deleteMany: vi.fn(async () => ({ count: counts[key] ?? 0 })),
  });

  const txClient: any = {
    orderStatusHistory: makeModel('orderStatusHistory'),
    orderItem: makeModel('orderItem'),
    returnItem: makeModel('returnItem'),
    return: makeModel('return'),
    payment: makeModel('payment'),
    invoice: makeModel('invoice'),
    saleItem: makeModel('saleItem'),
    sale: makeModel('sale'),
    order: makeModel('order'),
    heldSale: makeModel('heldSale'),
    paymentAllocation: makeModel('paymentAllocation'),
    financialAdjustment: makeModel('financialAdjustment'),
    financialPayment: makeModel('financialPayment'),
    financialObligation: makeModel('financialObligation'),
    financialParty: makeModel('financialParty'),
    cashMovement: makeModel('cashMovement'),
    shift: makeModel('shift'),
    inventoryMovement: makeModel('inventoryMovement'),
    stockAdjustment: makeModel('stockAdjustment'),
    inventoryCountAudit: makeModel('inventoryCountAudit'),
    inventoryCountItem: makeModel('inventoryCountItem'),
    inventoryCount: makeModel('inventoryCount'),
    auditLog: makeModel('auditLog'),
    loginAttempt: makeModel('loginAttempt'),
    rateLimitEvent: makeModel('rateLimitEvent'),
    systemUsageAlert: makeModel('systemUsageAlert'),
    systemUsageSnapshot: makeModel('systemUsageSnapshot'),
    siteSettings: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        let updated = 0;
        for (const k of where?.key?.in || []) {
          if (store.has(k)) {
            store.set(k, data.value);
            updated++;
          }
        }
        return { count: updated };
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const val = store.get(where.key);
        return val !== undefined ? { key: where.key, value: val } : null;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        store.set(where.key, data.value);
        return { key: where.key, value: data.value };
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const val = update?.value ?? create?.value;
        store.set(where.key, val);
        return { key: where.key, value: val };
      }),
    },
    $executeRawUnsafe: vi.fn(async () => 0),
  };

  return {
    mockRequireSuperAdmin: vi.fn(async () => ({
      employeeId: 'admin-1',
      employee: { name: 'مدير المتجر', role: { name: 'ADMIN' } },
    })),
    mockRevalidatePath: vi.fn(),
    mockSiteSettingsStore: store,
    deleteCounts: counts,
    mockPrisma: {
      $transaction: vi.fn(async (fn: any) => fn(txClient)),
      product: { count: vi.fn(async () => 2390) },
      productVariant: { count: vi.fn(async () => 2615) },
      category: { count: vi.fn(async () => 18) },
      brand: { count: vi.fn(async () => 36) },
      employee: { count: vi.fn(async () => 3) },
      siteSettings: txClient.siteSettings,
      __tx: txClient,
    },
  };
});

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));
vi.mock('@/lib/dal', () => ({
  requireSuperAdmin: mockRequireSuperAdmin,
}));
vi.mock('@/lib/db', () => ({
  prisma: mockPrisma,
}));

import { resetAllAccountsAction } from '../accounting-reset';
import { ACCOUNTING_RESET_CONFIRMATION_PHRASE, getLastAccountingResetAt } from '@/lib/accounting-reset';

describe('resetAllAccountsAction & performAccountingReset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSiteSettingsStore.clear();
    mockSiteSettingsStore.set('ghazal_courier_batches', JSON.stringify([{ id: 'b1' }]));
    mockSiteSettingsStore.set('ghazal_operating_expenses', JSON.stringify([{ id: 'e1' }]));
    mockSiteSettingsStore.set('ghazal_reward_redemptions', JSON.stringify([{ id: 'r1' }]));
    mockSiteSettingsStore.set('ghazal_printing_audit_log', JSON.stringify([{ id: 'p1' }]));
    mockSiteSettingsStore.set(
      'ghazal_reward_rules',
      JSON.stringify([{ id: 'rule-1', title: 'هدية', currentUsageCount: 14 }])
    );
    mockSiteSettingsStore.set('site_name', 'غزل للمكياج');

    (globalThis as any).__ghazal_resilient_vouchers = [{ id: 'v1' }];
    (globalThis as any).__ghazal_resilient_expenses = [{ id: 'ex1' }];
    (globalThis as any).__ghazal_demo_orders = [{ id: 'o1' }];
  });

  it('rejects reset when confirmation phrase does not match without touching database', async () => {
    const res = await resetAllAccountsAction('خطأ');

    expect(res.success).toBe(false);
    expect(mockRequireSuperAdmin).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('propagates authorization failure for non-admin callers', async () => {
    mockRequireSuperAdmin.mockRejectedValueOnce(new Error('Unauthorized'));

    await expect(
      resetAllAccountsAction(ACCOUNTING_RESET_CONFIRMATION_PHRASE)
    ).rejects.toThrow('Unauthorized');
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('resets all transactional tables, sequences, reward usage counts, and caches while preserving core data', async () => {
    const res = await resetAllAccountsAction(`  ${ACCOUNTING_RESET_CONFIRMATION_PHRASE}  `);

    expect(res.success).toBe(true);
    expect(res.preserved).toEqual({
      products: 2390,
      variants: 2615,
      categories: 18,
      brands: 36,
      employees: 3,
    });
    expect(res.deleted.siteSettingsCleared).toBe(4);
    expect(res.deleted.rewardRulesUsageReset).toBe(1);

    const expectedTotalDeleted = Object.values(deleteCounts).reduce((a, b) => a + b, 0);
    expect(res.totalDeleted).toBe(expectedTotalDeleted);

    expect(mockSiteSettingsStore.get('ghazal_courier_batches')).toBe('[]');
    expect(mockSiteSettingsStore.get('ghazal_operating_expenses')).toBe('[]');
    expect(mockSiteSettingsStore.get('ghazal_reward_redemptions')).toBe('[]');
    expect(mockSiteSettingsStore.get('ghazal_printing_audit_log')).toBe('[]');
    expect(mockSiteSettingsStore.get('site_name')).toBe('غزل للمكياج');
    expect(JSON.parse(mockSiteSettingsStore.get('ghazal_reward_rules')!)).toEqual([
      { id: 'rule-1', title: 'هدية', currentUsageCount: 0 },
    ]);

    expect((globalThis as any).__ghazal_resilient_vouchers).toEqual([]);
    expect((globalThis as any).__ghazal_resilient_expenses).toEqual([]);
    expect((globalThis as any).__ghazal_demo_orders).toEqual([]);

    expect(mockPrisma.__tx.$executeRawUnsafe).toHaveBeenCalledWith(
      expect.stringContaining("setval('invoice_number_seq', 999, true)")
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/settlements');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/system/retention');
  });

  it('empties the in-memory POS sales/credit/returns logs merged into the cashier invoice log', async () => {
    const salesLog = [{ reference: 'POS-OLD-1' }];
    (globalThis as any).__ghazal_pos_sales_log = salesLog;
    (globalThis as any).__ghazal_credit_sales = [{ id: 'c1' }];
    (globalThis as any).__ghazal_pos_returns_log = [{ id: 'r1' }];

    const res = await resetAllAccountsAction(ACCOUNTING_RESET_CONFIRMATION_PHRASE);

    expect(res.success).toBe(true);
    expect((globalThis as any).__ghazal_pos_sales_log).toBe(salesLog);
    expect(salesLog).toEqual([]);
    expect((globalThis as any).__ghazal_credit_sales).toEqual([]);
    expect((globalThis as any).__ghazal_pos_returns_log).toEqual([]);
  });

  it('exposes the reset time so cashier devices can sync their local invoice caches', async () => {
    expect(await getLastAccountingResetAt()).toBeNull();

    const res = await resetAllAccountsAction(ACCOUNTING_RESET_CONFIRMATION_PHRASE);

    expect(await getLastAccountingResetAt()).toBe(res.timestamp);
  });
});

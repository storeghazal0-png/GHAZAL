import { prisma } from './db';

export const ACCOUNTING_RESET_CONFIRMATION_PHRASE = 'تصفير الحسابات';

export const LAST_ACCOUNTING_RESET_KEY = 'last_accounting_reset';

/** ISO time of the most recent accounting reset, or null if none / unreadable. */
export async function getLastAccountingResetAt(): Promise<string | null> {
  try {
    const row = await prisma.siteSettings.findUnique({ where: { key: LAST_ACCOUNTING_RESET_KEY } });
    if (!row?.value) return null;
    const executedAt = JSON.parse(row.value)?.executedAt;
    return typeof executedAt === 'string' && !isNaN(Date.parse(executedAt)) ? executedAt : null;
  } catch {
    return null;
  }
}

export const ACCOUNTING_RESET_SETTING_KEYS = [
  'ghazal_courier_batches',
  'ghazal_operating_expenses',
  'ghazal_financial_vouchers',
  'ghazal_reward_redemptions',
  'ghazal_printing_audit_log',
] as const;

export interface AccountingResetDeletedCounts {
  orderStatusHistory: number;
  orderItem: number;
  returnItem: number;
  return: number;
  payment: number;
  invoice: number;
  saleItem: number;
  sale: number;
  order: number;
  heldSale: number;
  paymentAllocation: number;
  financialAdjustment: number;
  financialPayment: number;
  financialObligation: number;
  financialParty: number;
  cashMovement: number;
  shift: number;
  inventoryMovement: number;
  stockAdjustment: number;
  inventoryCountAudit: number;
  inventoryCountItem: number;
  inventoryCount: number;
  auditLog: number;
  loginAttempt: number;
  rateLimitEvent: number;
  systemUsageAlert: number;
  systemUsageSnapshot: number;
  siteSettingsCleared: number;
  rewardRulesUsageReset: number;
}

export interface AccountingResetResult {
  success: boolean;
  message: string;
  deleted: AccountingResetDeletedCounts;
  preserved: {
    products: number;
    variants: number;
    categories: number;
    brands: number;
    employees: number;
  };
  totalDeleted: number;
  timestamp: string;
}

function clearInMemoryAccountingCaches(): void {
  const g = globalThis as Record<string, any>;

  if (Array.isArray(g.__ghazal_resilient_vouchers)) {
    g.__ghazal_resilient_vouchers.length = 0;
  }
  if (Array.isArray(g.__ghazal_resilient_expenses)) {
    g.__ghazal_resilient_expenses.length = 0;
  }
  // POS in-memory sale/credit/return logs are merged into the cashier's invoice
  // log by getPOSSalesHistory, so they must be emptied too.
  for (const key of ['__ghazal_pos_sales_log', '__ghazal_credit_sales', '__ghazal_pos_returns_log']) {
    if (Array.isArray(g[key])) {
      g[key].length = 0;
    }
  }
  if (Array.isArray(g.__ghazal_demo_orders)) {
    g.__ghazal_demo_orders.length = 0;
  }
  if (Array.isArray(g.__ghazal_reward_redemptions)) {
    g.__ghazal_reward_redemptions.length = 0;
  }
  if (Array.isArray(g.__ghazal_reward_rules)) {
    g.__ghazal_reward_rules = g.__ghazal_reward_rules.map((r: any) => ({
      ...r,
      currentUsageCount: 0,
    }));
  }
  if (g.__ghazal_inventory_state && typeof g.__ghazal_inventory_state === 'object') {
    g.__ghazal_inventory_state.counts = {};
    g.__ghazal_inventory_state.vouchers = [];
  }
  if (g.__ghazal_store_settlements_state && typeof g.__ghazal_store_settlements_state === 'object') {
    g.__ghazal_store_settlements_state.cashSales = [];
    g.__ghazal_store_settlements_state.onlineOrders = [];
    g.__ghazal_store_settlements_state.cashDrawerSettlements = [];
    g.__ghazal_store_settlements_state.bankSettlements = [];
    g.__ghazal_store_settlements_state.purchaseInvoices = [];
    g.__ghazal_store_settlements_state.operatingExpenses = [];
    g.__ghazal_store_settlements_state.deliveryOrders = [];
    g.__ghazal_store_settlements_state.courierBatches = [];
    g.__ghazal_store_settlements_state.deliverySettlement = {
      courierName: g.__ghazal_store_settlements_state.deliverySettlement?.courierName || 'شبلي',
      deliveredOrdersCount: 0,
      returnedOrdersCount: 0,
      totalCodFils: 0,
      totalDeliveryFeesFils: 0,
      netSettlementExpectedFils: 0,
      remittedFils: 0,
      remainingFils: 0,
      remittances: [],
    };
  }
}

/**
 * Resets all transactional, accounting, debt, shift, inventory-movement,
 * invoice-sequence, and log records in a single atomic transaction while
 * preserving products, variants, categories, brands, employees, and store settings.
 */
export async function performAccountingReset(options: {
  triggeredByEmployeeId?: string;
  triggeredByName?: string;
} = {}): Promise<AccountingResetResult> {
  const now = new Date();

  const deleted = await prisma.$transaction(
    async (tx) => {
      const orderStatusHistory = (await tx.orderStatusHistory.deleteMany({})).count;
      const orderItem = (await tx.orderItem.deleteMany({})).count;
      const returnItem = (await tx.returnItem.deleteMany({})).count;
      const ret = (await tx.return.deleteMany({})).count;
      const payment = (await tx.payment.deleteMany({})).count;
      const invoice = (await tx.invoice.deleteMany({})).count;
      const saleItem = (await tx.saleItem.deleteMany({})).count;
      const sale = (await tx.sale.deleteMany({})).count;
      const order = (await tx.order.deleteMany({})).count;
      const heldSale = (await tx.heldSale.deleteMany({})).count;

      const paymentAllocation = (await tx.paymentAllocation.deleteMany({})).count;
      const financialAdjustment = (await tx.financialAdjustment.deleteMany({})).count;
      const financialPayment = (await tx.financialPayment.deleteMany({})).count;
      const financialObligation = (await tx.financialObligation.deleteMany({})).count;
      const financialParty = (await tx.financialParty.deleteMany({})).count;

      const cashMovement = (await tx.cashMovement.deleteMany({})).count;
      const shift = (await tx.shift.deleteMany({})).count;

      const inventoryMovement = (await tx.inventoryMovement.deleteMany({})).count;
      const stockAdjustment = (await tx.stockAdjustment.deleteMany({})).count;
      const inventoryCountAudit = (await tx.inventoryCountAudit.deleteMany({})).count;
      const inventoryCountItem = (await tx.inventoryCountItem.deleteMany({})).count;
      const inventoryCount = (await tx.inventoryCount.deleteMany({})).count;

      const auditLog = (await tx.auditLog.deleteMany({})).count;
      const loginAttempt = (await tx.loginAttempt.deleteMany({})).count;
      const rateLimitEvent = (await tx.rateLimitEvent.deleteMany({})).count;
      const systemUsageAlert = (await tx.systemUsageAlert.deleteMany({})).count;
      const systemUsageSnapshot = (await tx.systemUsageSnapshot.deleteMany({})).count;

      const resetSettings = await tx.siteSettings.updateMany({
        where: { key: { in: [...ACCOUNTING_RESET_SETTING_KEYS] } },
        data: { value: '[]' },
      });

      // Reset currentUsageCount inside reward rules while keeping the rules themselves
      let rewardRulesUsageReset = 0;
      const rewardRulesRow = await tx.siteSettings.findUnique({
        where: { key: 'ghazal_reward_rules' },
      });
      if (rewardRulesRow?.value) {
        try {
          const parsed = JSON.parse(rewardRulesRow.value);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const updatedRules = parsed.map((rule: any) => ({
              ...rule,
              currentUsageCount: 0,
            }));
            await tx.siteSettings.update({
              where: { key: 'ghazal_reward_rules' },
              data: { value: JSON.stringify(updatedRules) },
            });
            rewardRulesUsageReset = updatedRules.length;
          }
        } catch {
          // Ignore malformed JSON in reward rules
        }
      }

      // Reset sequential invoice number so next invoice starts at 1000
      await tx.$executeRawUnsafe(`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 'invoice_number_seq') THEN
            PERFORM setval('invoice_number_seq', 999, true);
          END IF;
        END $$;
      `);

      const resetRecord = {
        executedAt: now.toISOString(),
        triggeredByEmployeeId: options.triggeredByEmployeeId || null,
        triggeredByName: options.triggeredByName || 'ADMIN',
      };
      await tx.siteSettings.upsert({
        where: { key: LAST_ACCOUNTING_RESET_KEY },
        update: { value: JSON.stringify(resetRecord) },
        create: { key: LAST_ACCOUNTING_RESET_KEY, value: JSON.stringify(resetRecord) },
      });

      return {
        orderStatusHistory,
        orderItem,
        returnItem,
        return: ret,
        payment,
        invoice,
        saleItem,
        sale,
        order,
        heldSale,
        paymentAllocation,
        financialAdjustment,
        financialPayment,
        financialObligation,
        financialParty,
        cashMovement,
        shift,
        inventoryMovement,
        stockAdjustment,
        inventoryCountAudit,
        inventoryCountItem,
        inventoryCount,
        auditLog,
        loginAttempt,
        rateLimitEvent,
        systemUsageAlert,
        systemUsageSnapshot,
        siteSettingsCleared: resetSettings.count,
        rewardRulesUsageReset,
      };
    },
    { maxWait: 10000, timeout: 60000 }
  );

  clearInMemoryAccountingCaches();

  const [products, variants, categories, brands, employees] = await Promise.all([
    prisma.product.count(),
    prisma.productVariant.count(),
    prisma.category.count(),
    prisma.brand.count(),
    prisma.employee.count(),
  ]);

  const totalDeleted =
    deleted.orderStatusHistory +
    deleted.orderItem +
    deleted.returnItem +
    deleted.return +
    deleted.payment +
    deleted.invoice +
    deleted.saleItem +
    deleted.sale +
    deleted.order +
    deleted.heldSale +
    deleted.paymentAllocation +
    deleted.financialAdjustment +
    deleted.financialPayment +
    deleted.financialObligation +
    deleted.financialParty +
    deleted.cashMovement +
    deleted.shift +
    deleted.inventoryMovement +
    deleted.stockAdjustment +
    deleted.inventoryCountAudit +
    deleted.inventoryCountItem +
    deleted.inventoryCount +
    deleted.auditLog +
    deleted.loginAttempt +
    deleted.rateLimitEvent +
    deleted.systemUsageAlert +
    deleted.systemUsageSnapshot;

  return {
    success: true,
    message: `تم تصفير السجلات والحسابات بنجاح (${totalDeleted} سجل). تبدأ الفواتير من الرقم 1000، وتم الحفاظ على ${products} منتج و${variants} متغير و${categories} قسم و${brands} ماركة و${employees} موظف.`,
    deleted,
    preserved: { products, variants, categories, brands, employees },
    totalDeleted,
    timestamp: now.toISOString(),
  };
}

'use server';

import { revalidatePath } from 'next/cache';
import { requireSuperAdmin } from '@/lib/dal';
import {
  ACCOUNTING_RESET_CONFIRMATION_PHRASE,
  AccountingResetResult,
  performAccountingReset,
} from '@/lib/accounting-reset';

const ADMIN_REVALIDATION_PATHS = [
  '/admin',
  '/admin/dashboard',
  '/admin/settlements',
  '/admin/orders',
  '/admin/deliveries',
  '/admin/customers',
  '/admin/reports',
  '/admin/rewards',
  '/admin/pos/sales',
  '/admin/pos/shifts',
  '/admin/pos/cash',
  '/admin/inventory-counts',
  '/admin/system',
  '/admin/system/retention',
] as const;

export async function resetAllAccountsAction(
  confirmationText: string
): Promise<AccountingResetResult> {
  const session = await requireSuperAdmin();

  if (confirmationText.trim() !== ACCOUNTING_RESET_CONFIRMATION_PHRASE) {
    return {
      success: false,
      message: `يرجى كتابة عبارة التأكيد "${ACCOUNTING_RESET_CONFIRMATION_PHRASE}" بشكل صحيح لإتمام التصفير.`,
      deleted: {
        orderStatusHistory: 0,
        orderItem: 0,
        returnItem: 0,
        return: 0,
        payment: 0,
        invoice: 0,
        saleItem: 0,
        sale: 0,
        order: 0,
        heldSale: 0,
        paymentAllocation: 0,
        financialAdjustment: 0,
        financialPayment: 0,
        financialObligation: 0,
        financialParty: 0,
        cashMovement: 0,
        shift: 0,
        inventoryMovement: 0,
        stockAdjustment: 0,
        inventoryCountAudit: 0,
        inventoryCountItem: 0,
        inventoryCount: 0,
        auditLog: 0,
        loginAttempt: 0,
        rateLimitEvent: 0,
        systemUsageAlert: 0,
        systemUsageSnapshot: 0,
        siteSettingsCleared: 0,
        rewardRulesUsageReset: 0,
      },
      preserved: {
        products: 0,
        variants: 0,
        categories: 0,
        brands: 0,
        employees: 0,
      },
      totalDeleted: 0,
      timestamp: new Date().toISOString(),
    };
  }

  const result = await performAccountingReset({
    triggeredByEmployeeId: session.employeeId,
    triggeredByName: session.employee?.name || 'ADMIN',
  });

  for (const path of ADMIN_REVALIDATION_PATHS) {
    try {
      revalidatePath(path);
    } catch {
      // Ignore revalidation errors outside Next request context
    }
  }

  return result;
}

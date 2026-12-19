'use server';

import { requireAuth } from '@/lib/dal';
import { getPOSSalesHistory } from '@/actions/pos';
import { getAllOperatingExpenses, getAllFinancialVouchers } from '@/actions/finance';
import { getProductSalesAnalytics } from '@/actions/product-reports';
import { getProfitData } from '@/actions/admin-accounting';

/**
 * Data for the profit and reports tabs of the settlements page. It is loaded only
 * when one of those tabs is opened, because it reads the whole catalog and sales.
 */
export async function getSettlementsReportData() {
  const session = await requireAuth();
  // Costs and profit are admin-only.
  const isAdmin = ['ADMIN', 'SUPER ADMIN'].includes((session.employee?.role?.name || '').toUpperCase());

  const [posHistoryRes, expenses, vouchers, productAnalytics, profitData] = await Promise.all([
    getPOSSalesHistory().catch(() => ({ sales: [] })),
    getAllOperatingExpenses().catch(() => []),
    getAllFinancialVouchers().catch(() => []),
    getProductSalesAnalytics().catch(() => undefined),
    isAdmin ? getProfitData() : Promise.resolve(undefined),
  ]);

  return {
    reportsData: {
      sales: posHistoryRes?.sales || [],
      expenses: expenses || [],
      vouchers: vouchers || [],
      productAnalytics,
      profitRecords: profitData?.records,
    },
    profitData,
  };
}

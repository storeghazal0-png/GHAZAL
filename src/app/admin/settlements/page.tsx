import React from 'react';
import { requireAuth } from '@/lib/dal';
import { AdminSidebar } from '@/components/AdminSidebar';
import AdminSettlementsClient from './AdminSettlementsClient';
import { getSettlementsDashboardData } from '@/actions/settlements';
import { getPOSSalesHistory } from '@/actions/pos';
import { getAllOperatingExpenses, getAllFinancialVouchers } from '@/actions/finance';
import { getProductSalesAnalytics } from '@/actions/product-reports';
import { getPrintingSettings } from '@/actions/admin-pos';
import { getProfitData } from '@/actions/admin-accounting';

export default async function AdminSettlementsPage({
  searchParams
}: {
  searchParams: Promise<{ channel?: string; q?: string; tab?: string }>;
}) {
  const session = await requireAuth();
  const resolvedParams = await searchParams;
  const channel = resolvedParams?.channel;
  const initialQuery = resolvedParams?.q || resolvedParams?.tab;

  // Costs, profit and invoice deletion are admin-only.
  const isAdmin = ['ADMIN', 'SUPER ADMIN'].includes((session.employee?.role?.name || '').toUpperCase());

  const [initialData, posHistoryRes, expenses, vouchers, productAnalytics, printingSettings, profitData] = await Promise.all([
    getSettlementsDashboardData(channel),
    getPOSSalesHistory().catch(() => ({ sales: [] })),
    getAllOperatingExpenses().catch(() => []),
    getAllFinancialVouchers().catch(() => []),
    getProductSalesAnalytics().catch(() => undefined),
    getPrintingSettings().catch(() => undefined),
    isAdmin ? getProfitData() : Promise.resolve(undefined)
  ]);

  const reportsData = {
    sales: posHistoryRes?.sales || [],
    expenses: expenses || [],
    vouchers: vouchers || [],
    productAnalytics,
    profitRecords: profitData?.records
  };

  return (
    <div className="flex flex-col md:flex-row min-h-screen bg-[#FBFBFC]" dir="rtl">
      <AdminSidebar
        employeeName={session.employee.name}
        roleName={session?.employee?.role?.name || 'ADMIN'}
      />

      <main className="flex-1 w-full max-w-full overflow-y-auto">
        <AdminSettlementsClient
          initialData={initialData}
          currentUserRole={session?.employee?.role?.name || 'ADMIN'}
          initialQueryParam={initialQuery}
          reportsData={reportsData}
          printingSettings={printingSettings}
          profitData={profitData}
          isAdmin={isAdmin}
        />
      </main>
    </div>
  );
}

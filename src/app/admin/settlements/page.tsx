import React from 'react';
import { requireAuth } from '@/lib/dal';
import { AdminSidebar } from '@/components/AdminSidebar';
import AdminSettlementsClient from './AdminSettlementsClient';
import { getSettlementsDashboardData } from '@/actions/settlements';
import { getSettlementsReportData } from '@/actions/settlements-reports';
import { getPrintingSettings } from '@/actions/admin-pos';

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

  // The profit and reports tabs load their data when opened (getSettlementsReportData).
  const [initialData, printingSettings] = await Promise.all([
    getSettlementsDashboardData(channel),
    getPrintingSettings().catch(() => undefined)
  ]);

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
          printingSettings={printingSettings}
          loadReports={getSettlementsReportData}
          isAdmin={isAdmin}
        />
      </main>
    </div>
  );
}

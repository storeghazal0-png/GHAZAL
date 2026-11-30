import React from 'react';
import { requireAuth } from '@/lib/dal';
import { AdminSidebar } from '@/components/AdminSidebar';
import {
  getSystemResourcesOverviewAction,
  getSystemTablesBreakdownAction,
  getSystemStorageBreakdownAction,
  getSystemResourcesHistoryAction,
} from '@/actions/system-resources';
import { SystemResourcesClient } from './SystemResourcesClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'مراقبة موارد النظام و Supabase | لوحة إدارة غزل',
  description: 'المتابعة الفورية لاستهلاك قاعدة البيانات والملفات وحماية خطة Supabase المجانية',
};

export default async function AdminSystemResourcesPage() {
  const session = await requireAuth();

  const [overviewRes, tablesRes, storageRes, historyRes] = await Promise.all([
    getSystemResourcesOverviewAction(),
    getSystemTablesBreakdownAction(),
    getSystemStorageBreakdownAction(),
    getSystemResourcesHistoryAction(),
  ]);

  const overview = overviewRes.success && overviewRes.overview ? overviewRes.overview : null;

  if (!overview) {
    return (
      <div className="flex flex-col md:flex-row h-screen bg-[#FAF8F5] overflow-hidden" dir="rtl">
        <AdminSidebar
          employeeName={session.employee.name}
          roleName={session?.employee?.role?.name || 'ADMIN'}
        />
        <main className="flex-1 overflow-y-auto p-4 md:p-8 font-sans w-full max-w-full flex items-center justify-center">
          <div className="bg-white p-8 rounded-2xl border border-rose-200 text-center max-w-md space-y-3 shadow-xs">
            <h2 className="text-lg font-bold text-rose-700">تعذر فحص موارد النظام</h2>
            <p className="text-xs text-zinc-600">
              {overviewRes.error || 'حدث خطأ أثناء الاتصال بقاعدة البيانات لقياس الموارد.'}
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row h-screen bg-[#FAF8F5] overflow-hidden" dir="rtl">
      <AdminSidebar
        employeeName={session.employee.name}
        roleName={session?.employee?.role?.name || 'ADMIN'}
      />
      <main className="flex-1 overflow-y-auto p-4 md:p-8 font-sans w-full max-w-full">
        <SystemResourcesClient
          initialOverview={overview}
          initialTables={tablesRes.tables || overview.topTables}
          initialStorage={{
            buckets: storageRes.buckets || overview.storage.buckets || [],
            largestFiles: storageRes.largestFiles || [],
          }}
          initialHistory={historyRes.history}
        />
      </main>
    </div>
  );
}

import React from 'react';
import { requireAdmin } from '@/lib/dal';
import { getPrintingAuditLog, getPrintingSettings } from '@/actions/admin-pos';
import { AdminSidebar } from '@/components/AdminSidebar';
import PrintingStudioClient from './PrintingStudioClient';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPrintingPage() {
  const session = await requireAdmin();
  const [settings, auditLog] = await Promise.all([
    getPrintingSettings(),
    getPrintingAuditLog(),
  ]);

  return (
    <div
      className="flex flex-col md:flex-row h-screen bg-[var(--color-ivory-100)] overflow-hidden"
      dir="rtl"
    >
      <AdminSidebar
        employeeName={session.employee?.name || 'Admin'}
        roleName={session.employee?.role?.name || 'ADMIN'}
      />
      <main className="flex-1 min-w-0 w-full max-w-full overflow-y-auto font-sans">
        <PrintingStudioClient initialSettings={settings} initialAuditLog={auditLog} />
      </main>
    </div>
  );
}

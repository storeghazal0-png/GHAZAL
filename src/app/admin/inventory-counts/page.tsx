import React from 'react';
import { requireAdmin } from '@/lib/dal';
import { getInventoryCountsAction } from '@/actions/inventory-counts';
import { AdminSidebar } from '@/components/AdminSidebar';
import InventoryCountsClient from './InventoryCountsClient';

export const dynamic = 'force-dynamic';

export default async function InventoryCountsPage() {
  const session = await requireAdmin();
  const res = await getInventoryCountsAction();
  const initialCounts = res.success ? res.counts : [];

  return (
    <div className="flex flex-col md:flex-row h-screen bg-[var(--color-ivory-100)] overflow-hidden" dir="rtl">
      <AdminSidebar employeeName={session.employee.name} roleName={session?.employee?.role?.name || "ADMIN"} />
      <main className="flex-1 overflow-y-auto w-full max-w-full">
        <InventoryCountsClient initialCounts={initialCounts} />
      </main>
    </div>
  );
}

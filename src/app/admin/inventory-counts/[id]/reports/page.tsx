import React from 'react';
import { requireAdmin } from '@/lib/dal';
import { getInventoryCountByIdAction } from '@/actions/inventory-counts';
import { notFound } from 'next/navigation';
import { AdminSidebar } from '@/components/AdminSidebar';
import InventoryCountReportsClient from './InventoryCountReportsClient';

export const dynamic = 'force-dynamic';

export default async function InventoryCountReportsPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  const res = await getInventoryCountByIdAction(id);

  if (!res.success || !res.count) {
    notFound();
  }

  return (
    <div className="flex flex-col md:flex-row h-screen bg-[var(--color-ivory-100)] overflow-hidden" dir="rtl">
      <AdminSidebar employeeName={session.employee.name} roleName={session?.employee?.role?.name || "ADMIN"} />
      <main className="flex-1 overflow-y-auto w-full max-w-full">
        <InventoryCountReportsClient count={res.count} />
      </main>
    </div>
  );
}

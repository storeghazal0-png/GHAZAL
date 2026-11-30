import React from 'react';
import { requireAdmin } from '@/lib/dal';
import { getInventoryCountByIdAction } from '@/actions/inventory-counts';
import { notFound, redirect } from 'next/navigation';
import { AdminSidebar } from '@/components/AdminSidebar';
import InventoryCountEditorClient from './InventoryCountEditorClient';

export const dynamic = 'force-dynamic';

export default async function InventoryCountEditPage({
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

  // If already approved, redirect to view page
  if (res.count.status === 'APPROVED' || res.count.status === 'ARCHIVED') {
    redirect(`/admin/inventory-counts/${id}`);
  }

  return (
    <div className="flex flex-col md:flex-row h-screen bg-[var(--color-ivory-100)] overflow-hidden" dir="rtl">
      <AdminSidebar employeeName={session.employee.name} roleName={session?.employee?.role?.name || "ADMIN"} />
      <main className="flex-1 overflow-y-auto w-full max-w-full">
        <InventoryCountEditorClient initialCount={res.count} />
      </main>
    </div>
  );
}

import React from 'react';
import { requireAdmin } from '@/lib/dal';
import { getInventoryCountByIdAction } from '@/actions/inventory-counts';
import { notFound, redirect } from 'next/navigation';
import InventoryCountEditorClient from './InventoryCountEditorClient';

export const dynamic = 'force-dynamic';

export default async function InventoryCountEditPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const res = await getInventoryCountByIdAction(id);

  if (!res.success || !res.count) {
    notFound();
  }

  // If already approved, redirect to view page
  if (res.count.status === 'APPROVED' || res.count.status === 'ARCHIVED') {
    redirect(`/admin/inventory-counts/${id}`);
  }

  return <InventoryCountEditorClient initialCount={res.count} />;
}

import React from 'react';
import { requireAdmin } from '@/lib/dal';
import { getInventoryCountByIdAction } from '@/actions/inventory-counts';
import { notFound } from 'next/navigation';
import InventoryCountDetailClient from './InventoryCountDetailClient';

export const dynamic = 'force-dynamic';

export default async function InventoryCountDetailPage({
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

  return <InventoryCountDetailClient count={res.count} />;
}

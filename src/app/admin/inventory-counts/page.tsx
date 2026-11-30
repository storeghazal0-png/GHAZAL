import React from 'react';
import { requireAdmin } from '@/lib/dal';
import { getInventoryCountsAction } from '@/actions/inventory-counts';
import InventoryCountsClient from './InventoryCountsClient';

export const dynamic = 'force-dynamic';

export default async function InventoryCountsPage() {
  await requireAdmin();
  const res = await getInventoryCountsAction();
  const initialCounts = res.success ? res.counts : [];

  return <InventoryCountsClient initialCounts={initialCounts} />;
}

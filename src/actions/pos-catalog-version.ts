'use server';

import { createHash } from 'crypto';
import { requirePermission } from '@/lib/dal';
import { getCacheVersion } from '@/lib/cache-invalidation';
import { loadActivePromotions } from '@/lib/promotions-server';
import { getPrintingSettings } from '@/actions/admin-pos';

/**
 * Small fingerprint of everything the cashier screen syncs from the admin panel:
 * product edits (version number), active offers and printing settings. The
 * cashier downloads the catalog again only when it changes.
 */
export async function getPOSCatalogVersion(): Promise<string> {
  await requirePermission('pos:access');
  const [version, promotions, printing] = await Promise.all([
    getCacheVersion('pos_catalog'),
    loadActivePromotions('POS'),
    getPrintingSettings(),
  ]);
  return createHash('sha1').update(JSON.stringify([version, promotions, printing])).digest('hex');
}

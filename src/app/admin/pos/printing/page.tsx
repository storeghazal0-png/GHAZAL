import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/dal';

export const dynamic = 'force-dynamic';

export default async function AdminPosPrintingRedirectPage() {
  await requireAdmin();
  redirect('/admin/settings/printing');
}

import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/dal';
import { getStorageAdmin, POS_LOCAL_BUCKET, POS_LOCAL_OBJECT } from '@/lib/pos-local-package';

export const dynamic = 'force-dynamic';

// Admin-only: redirects to a 10-minute signed URL for the private local package.
export async function GET() {
  await requirePermission('manage:settings');

  const supabase = getStorageAdmin();
  if (!supabase) {
    return new NextResponse('التخزين غير مهيأ على الخادم', { status: 503 });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase.storage
    .from(POS_LOCAL_BUCKET)
    .createSignedUrl(POS_LOCAL_OBJECT, 600, { download: `GHAZAL-POS-Local-${stamp}.zip` });

  if (error || !data?.signedUrl) {
    return new NextResponse('لم يتم رفع الحزمة المحلية بعد', { status: 404 });
  }

  return NextResponse.redirect(data.signedUrl, {
    status: 302,
    headers: { 'Cache-Control': 'no-store' },
  });
}

import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { runSystemResourcesCronCheckAction } from '@/actions/system-resources';

export const dynamic = 'force-dynamic';

/**
 * Scheduled Cron Job — فحص دوري لاستهلاك موارد Supabase وتسجيل اللقطة اليومية والتنبيهات
 * يُنفذ كل 6 ساعات أو يومياً عبر Vercel Cron
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  // Fail closed: without a configured secret nothing runs.
  if (!cronSecret) {
    return new NextResponse('Cron secret not configured on server', { status: 500 });
  }

  const authHeader = request.headers.get('authorization') || '';
  const expectedHeader = `Bearer ${cronSecret}`;

  let isAuthorized = false;
  try {
    const authBuf = Buffer.from(authHeader);
    const expBuf = Buffer.from(expectedHeader);
    isAuthorized = authBuf.length === expBuf.length && crypto.timingSafeEqual(authBuf, expBuf);
  } catch {
    isAuthorized = false;
  }

  if (!isAuthorized) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  try {
    const result = await runSystemResourcesCronCheckAction();
    return NextResponse.json(result);
  } catch (error: any) {
    console.error('[Cron system-resources] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'System resources cron check failed' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  return GET(request);
}

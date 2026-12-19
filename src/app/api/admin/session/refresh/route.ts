import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getCurrentSession, setSessionCookie } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * Renews the admin session cookie while the admin is active.
 *
 * This is a Route Handler on purpose: a Server Action that writes cookies makes
 * Next.js re-render the current page (and re-run all of its database queries).
 */
export async function POST() {
  const session = await getCurrentSession();
  const role = session?.employee?.role?.name?.toUpperCase();
  if (!session || (role !== 'ADMIN' && role !== 'SUPER ADMIN')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }

  const cookieStore = await cookies();
  const token = cookieStore.get('ghazal_session')?.value || cookieStore.get('dahab_session')?.value;
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }

  await setSessionCookie(token, session.expiresAt, role);
  return NextResponse.json({ expiresAt: session.expiresAt.toISOString() }, { headers: NO_STORE });
}

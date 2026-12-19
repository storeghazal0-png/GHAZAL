'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { expireAdminSession } from '@/actions/auth';
import { isTouchDue, readTouchState, writeTouchState } from '@/lib/session-touch';

const ADMIN_IDLE_TIMEOUT_MS = 60 * 60 * 1000;

export function AdminAutoRefresher() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname.startsWith('/admin/login') || pathname.startsWith('/admin/forgot-password')) return;

    let expiresAt = Date.now() + ADMIN_IDLE_TIMEOUT_MS;
    let touching = false;
    let stopped = false;
    let pendingLogoutRedirect = false;

    const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

    const redirectToAdminLogin = (targetUrl = '/admin/login') => {
      if (typeof window === 'undefined') return;
      // Full browser navigation avoids Next.js _rsc payload fetches when auth expires.
      window.location.replace(targetUrl);
    };

    const runIdleLogout = async () => {
      if (!isOnline()) {
        pendingLogoutRedirect = true;
        return;
      }
      pendingLogoutRedirect = false;
      try {
        const res = await expireAdminSession();
        redirectToAdminLogin(res?.redirectUrl || '/admin/login');
      } catch {
        if (!isOnline()) {
          pendingLogoutRedirect = true;
          return;
        }
        redirectToAdminLogin('/admin/login');
      }
    };

    const expireIfIdle = () => {
      if (stopped) return true;
      // Another tab may have renewed the shared session since.
      expiresAt = Math.max(expiresAt, readTouchState().expiresAt);
      if (Date.now() < expiresAt) return false;
      stopped = true;
      void runIdleLogout();
      return true;
    };

    const touch = async () => {
      if (stopped || touching || !isOnline()) return;
      touching = true;
      // Stamped before the request, so a failure is not retried for five minutes.
      writeTouchState({ lastTouchAt: Date.now() });
      try {
        const res = await fetch('/api/admin/session/refresh', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (res.status === 401) {
          stopped = true;
          redirectToAdminLogin('/admin/login');
          return;
        }
        if (!res.ok) return;
        const body = (await res.json()) as { expiresAt: string };
        const nextExpiry = new Date(body.expiresAt).getTime();
        if (Number.isFinite(nextExpiry)) {
          expiresAt = nextExpiry;
          writeTouchState({ expiresAt: nextExpiry });
        }
      } catch {
        // Ignore transient offline/network errors; authenticated requests check server expiry.
      } finally {
        touching = false;
      }
    };

    const onActivity = (event: Event) => {
      if (!event.isTrusted || stopped || expireIfIdle()) return;
      if (isTouchDue(readTouchState().lastTouchAt, Date.now())) void touch();
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') expireIfIdle();
    };

    const onOnline = () => {
      expiresAt = Math.max(expiresAt, readTouchState().expiresAt);
      if (pendingLogoutRedirect || Date.now() >= expiresAt) {
        stopped = true;
        void runIdleLogout();
      }
    };

    document.addEventListener('click', onActivity);
    document.addEventListener('keydown', onActivity);
    document.addEventListener('input', onActivity);
    document.addEventListener('wheel', onActivity, true);
    document.addEventListener('touchstart', onActivity, true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    const expiryTimer = setInterval(expireIfIdle, 1000);

    return () => {
      stopped = true;
      clearInterval(expiryTimer);
      document.removeEventListener('click', onActivity);
      document.removeEventListener('keydown', onActivity);
      document.removeEventListener('input', onActivity);
      document.removeEventListener('wheel', onActivity, true);
      document.removeEventListener('touchstart', onActivity, true);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [pathname]);

  return null;
}

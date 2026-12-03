'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { expireAdminSession, refreshAdminSession } from '@/actions/auth';

const ADMIN_IDLE_TIMEOUT_MS = 60 * 60 * 1000;
const MAX_TOUCH_INTERVAL_MS = 30 * 1000;

export function AdminAutoRefresher() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname.startsWith('/admin/login') || pathname.startsWith('/admin/forgot-password')) return;

    let expiresAt = Date.now() + ADMIN_IDLE_TIMEOUT_MS;
    let lastTouchAt = Date.now();
    let touchTimer: ReturnType<typeof setTimeout> | null = null;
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
      if (Date.now() < expiresAt) return false;
      stopped = true;
      void runIdleLogout();
      return true;
    };

    const touch = async () => {
      touchTimer = null;
      if (stopped || touching || expireIfIdle() || !isOnline()) return;
      touching = true;
      try {
        const nextExpiry = await refreshAdminSession();
        if (!nextExpiry) {
          stopped = true;
          redirectToAdminLogin('/admin/login');
          return;
        }
        expiresAt = new Date(nextExpiry).getTime();
        lastTouchAt = Date.now();
      } catch {
        // Ignore transient offline/network errors; authenticated requests check server expiry.
      } finally {
        touching = false;
      }
    };

    const onActivity = (event: Event) => {
      if (!event.isTrusted || stopped || expireIfIdle()) return;
      if (touchTimer) clearTimeout(touchTimer);
      const delay = Date.now() - lastTouchAt >= MAX_TOUCH_INTERVAL_MS ? 0 : 1000;
      touchTimer = setTimeout(touch, delay);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') expireIfIdle();
    };

    const onOnline = () => {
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
      if (touchTimer) clearTimeout(touchTimer);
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

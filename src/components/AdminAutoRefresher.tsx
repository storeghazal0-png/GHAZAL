'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { logout, refreshAdminSession } from '@/actions/auth';

const ADMIN_IDLE_TIMEOUT_MS = 60 * 60 * 1000;
const MAX_TOUCH_INTERVAL_MS = 30 * 1000;

export function AdminAutoRefresher() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === '/admin/login' || pathname === '/admin/forgot-password') return;

    let expiresAt = Date.now() + ADMIN_IDLE_TIMEOUT_MS;
    let lastTouchAt = Date.now();
    let touchTimer: ReturnType<typeof setTimeout> | null = null;
    let touching = false;
    let stopped = false;

    const expireIfIdle = () => {
      if (stopped) return true;
      if (Date.now() < expiresAt) return false;
      stopped = true;
      void logout().catch(() => {
        router.replace('/admin/login');
        router.refresh();
      });
      return true;
    };

    const touch = async () => {
      touchTimer = null;
      if (stopped || touching || expireIfIdle()) return;
      touching = true;
      try {
        const nextExpiry = await refreshAdminSession();
        if (!nextExpiry) {
          stopped = true;
          router.replace('/admin/login');
          router.refresh();
          return;
        }
        expiresAt = new Date(nextExpiry).getTime();
        lastTouchAt = Date.now();
      } catch {
        // The next authenticated request will check the server-side expiry.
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

    document.addEventListener('click', onActivity);
    document.addEventListener('keydown', onActivity);
    document.addEventListener('input', onActivity);
    document.addEventListener('wheel', onActivity, true);
    document.addEventListener('touchstart', onActivity, true);
    document.addEventListener('visibilitychange', onVisible);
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
    };
  }, [pathname, router]);

  return null;
}

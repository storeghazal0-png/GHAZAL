import { describe, expect, it, vi } from 'vitest';

// The cashier cookie must outlive the cashier-screen session (up to 24 h), or a sale
// sent after it expired is bounced to the sign-in page ("unexpected response").
const jar = vi.hoisted(() => ({ set: [] as any[] }));
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ set: (name: string, value: string, options: any) => jar.set.push({ name, options }) })),
}));
vi.mock('@/lib/db', () => ({ prisma: {} }));

import { setSessionCookie } from '@/lib/auth';

describe('session cookie lifetime', () => {
  it('keeps the cashier cookie for 24 hours and the admin cookie for 1 hour', async () => {
    const twelveHours = new Date(Date.now() + 12 * 3600_000);
    await setSessionCookie('t', twelveHours, 'CASHIER');
    const cashier = jar.set.find((c) => c.name === 'ghazal_session').options;
    expect(cashier.maxAge).toBe(24 * 3600);
    expect(cashier.expires.getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);

    jar.set = [];
    const oneHour = new Date(Date.now() + 3600_000);
    await setSessionCookie('t', oneHour, 'ADMIN');
    const admin = jar.set.find((c) => c.name === 'ghazal_session').options;
    expect(admin.maxAge).toBe(3600);
    expect(admin.expires).toEqual(oneHour);
  });
});

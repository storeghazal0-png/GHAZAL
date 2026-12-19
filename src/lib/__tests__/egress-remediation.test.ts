import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  session: null as any,
  findMany: vi.fn(),
  setSessionCookie: vi.fn(),
  cookieToken: 'token' as string | undefined,
  cleanup: vi.fn(async () => ({})),
  resources: vi.fn(async () => ({ success: true })),
}));

vi.mock('@/lib/auth', () => ({ getCurrentSession: async () => m.session, setSessionCookie: m.setSessionCookie }));
vi.mock('@/lib/dal', () => ({ getEmployeePermissions: async () => [] }));
vi.mock('@/lib/db', () => ({ prisma: { product: { findMany: m.findMany } } }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => true }));
vi.mock('@/lib/promotions-server', () => ({ loadActivePromotions: async () => [] }));
vi.mock('@/lib/data-retention', () => ({ performDataRetentionCleanup: m.cleanup }));
vi.mock('@/actions/system-resources', () => ({ runSystemResourcesCronCheckAction: m.resources }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (m.cookieToken ? { value: m.cookieToken } : undefined) }),
}));

const as = (role: string) => ({ employeeId: 'e1', expiresAt: new Date('2030-01-01'), employee: { role: { name: role } } });

beforeEach(() => {
  vi.clearAllMocks();
  m.session = null;
  m.findMany.mockResolvedValue([
    { id: 'p1', nameAr: 'x', variants: [{ id: 'v1', price: 1000, costPrice: 400 }] },
  ]);
});
afterEach(() => vi.unstubAllEnvs());

describe('POS catalog API', () => {
  const call = async () => (await import('@/app/api/pos/catalog/route')).GET({} as any);

  it('rejects anonymous callers without reading the database', async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(m.findMany).not.toHaveBeenCalled();
  });

  it('hides cost prices from cashiers and is never cached publicly', async () => {
    m.session = as('Cashier');
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body: any = await res.json();
    expect(body.products[0].variants[0].price).toBeDefined();
    expect(body.products[0].variants[0]).not.toHaveProperty('costPrice');
  });

  it('keeps cost prices for admins', async () => {
    m.session = as('ADMIN');
    const body: any = await (await call()).json();
    expect(body.products[0].variants[0].costPrice).toBe(400);
  });

  it('rejects staff without POS permission', async () => {
    m.session = as('DRIVER');
    expect((await call()).status).toBe(403);
  });
});

describe.each([
  ['data-retention', () => import('@/app/api/cron/data-retention/route'), () => m.cleanup],
  ['system-resources', () => import('@/app/api/cron/system-resources/route'), () => m.resources],
])('cron %s', (_name, load, job) => {
  const call = async (authorization?: string) =>
    (await load()).GET(new Request('http://localhost/cron', { headers: authorization ? { authorization } : {} }));

  it('fails closed when CRON_SECRET is missing', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await call('Bearer anything')).status).toBe(500);
    expect(job()).not.toHaveBeenCalled();
  });

  it('rejects a wrong or missing secret', async () => {
    vi.stubEnv('CRON_SECRET', 'right');
    expect((await call()).status).toBe(401);
    expect((await call('Bearer wrong')).status).toBe(401);
    expect(job()).not.toHaveBeenCalled();
  });
});

describe('admin session refresh route', () => {
  const call = async () => (await import('@/app/api/admin/session/refresh/route')).POST();

  it.each([null, 'Cashier'])('rejects %s without touching cookies', async (role) => {
    m.session = role && as(role);
    expect((await call()).status).toBe(401);
    expect(m.setSessionCookie).not.toHaveBeenCalled();
  });

  it('renews the cookie with the server expiry', async () => {
    m.session = as('ADMIN');
    const res = await call();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ expiresAt: '2030-01-01T00:00:00.000Z' });
    expect(m.setSessionCookie).toHaveBeenCalledWith('token', m.session.expiresAt, 'ADMIN');
  });
});

describe('session renewal throttle', () => {
  it('allows at most one renewal per five minutes', async () => {
    const { isTouchDue } = await import('@/lib/session-touch');
    const now = 10_000_000;
    expect(isTouchDue(now - 4 * 60_000, now)).toBe(false);
    expect(isTouchDue(now - 5 * 60_000, now)).toBe(true);
    expect(isTouchDue(now + 60_000, now)).toBe(true);
  });
});

describe('admin products query', () => {
  it('parses the URL and counts the tabs like the old in-browser filter', async () => {
    const q = await import('@/lib/admin-products-query');
    expect(q.parseAdminProductsFilters({ channel: 'POS', page: '-2', q: '  أحمر ' })).toEqual({
      channel: 'pos', category: '', q: 'أحمر', page: 1,
    });
    expect(q.buildAdminProductsWhere(q.parseAdminProductsFilters({}))).toEqual({});
    expect(
      q.countAdminProductTabs([
        { channel: 'ONLINE', isVisible: true, _count: { _all: 2 } },
        { channel: 'POS', isVisible: false, _count: { _all: 3 } },
        { channel: '', isVisible: false, _count: { _all: 1 } },
        { channel: 'SHARED', isVisible: true, _count: { _all: 4 } },
      ])
    ).toEqual({ all: 10, online: 2, pos: 4, shared: 4 });
  });
});

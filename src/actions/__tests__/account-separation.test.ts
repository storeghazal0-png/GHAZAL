import { beforeEach, describe, expect, it, vi } from 'vitest';

// Cashier accounts: cashier screen only, PIN sign-in, no email needed.
// Admin accounts: admin panel only. No built-in fallback passwords.
const db = vi.hoisted(() => ({
  employees: [] as any[],
  roles: [] as any[],
  created: [] as any[],
  findManyWhere: null as any,
}));
const authMock = vi.hoisted(() => ({
  verifyPassword: vi.fn(async (plain: string, hash: string) => hash === `hash:${plain}`),
  hashPassword: vi.fn(async (plain: string) => `hash:${plain}`),
  createSession: vi.fn(async (_id: string, role?: string) => ({ token: 't', expiresAt: new Date(), role: role || 'ADMIN' })),
  setSessionCookie: vi.fn(async () => {}),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
  cookies: vi.fn(async () => ({ get: () => undefined, set: () => {}, delete: () => {} })),
}));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock('@/lib/dal', () => ({
  requirePermission: vi.fn(async () => ({ employeeId: 'admin-1' })),
  requireSuperAdmin: vi.fn(async () => ({ employeeId: 'admin-1' })),
}));
vi.mock('@/lib/auth', () => ({
  ...authMock,
  deleteSessionCookie: vi.fn(),
  invalidateSession: vi.fn(),
  getCurrentSession: vi.fn(async () => null),
}));
vi.mock('@/lib/db', () => {
  const byEmail = (email: string) => db.employees.find((e) => e.email === email) || null;
  const byId = (id: string) => db.employees.find((e) => e.id === id) || null;
  return {
    prisma: {
      employee: {
        findUnique: vi.fn(async ({ where }: any) => (where.email ? byEmail(where.email) : byId(where.id))),
        findMany: vi.fn(async ({ where }: any) => {
          db.findManyWhere = where;
          return db.employees.filter((e) => e.isActive && e.role.name === 'CASHIER');
        }),
        create: vi.fn(async ({ data }: any) => {
          db.created.push(data);
          return { id: 'new-1', ...data };
        }),
        update: vi.fn(async () => ({})),
      },
      role: { findUnique: vi.fn(async ({ where }: any) => db.roles.find((r) => r.id === where.id) || null) },
      loginAttempt: { create: vi.fn(async () => ({})) },
      auditLog: { create: vi.fn(async () => ({})) },
      employeePermission: { createMany: vi.fn(async () => ({})) },
      rateLimitEvent: { count: vi.fn(async () => 0), create: vi.fn(async () => ({})) },
    },
  };
});

import { login } from '@/actions/auth';
import { createEmployee, getPOSActiveEmployees, switchCashierEmployee } from '@/actions/employees';

const ADMIN_ROLE = { id: 'r-admin', name: 'ADMIN' };
const CASHIER_ROLE = { id: 'r-cashier', name: 'CASHIER' };
const base = { isActive: true, failedAttempts: 0, lockoutUntil: null, mfaEnabled: false };

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function attempt(fn: () => Promise<any>) {
  try {
    return await fn();
  } catch (e: any) {
    if (String(e.message).startsWith('REDIRECT:')) return { redirect: e.message.slice(9) };
    throw e;
  }
}

beforeEach(() => {
  db.roles = [ADMIN_ROLE, CASHIER_ROLE];
  db.created = [];
  db.employees = [
    { ...base, id: 'admin-1', name: 'المدير', email: 'owner@example.com', passwordHash: 'hash:Str0ngPass!', pinHash: null, role: ADMIN_ROLE },
    { ...base, id: 'cash-1', name: 'سارة', email: 'cashier-x@cashier.ghazal.local', passwordHash: 'hash:4821', pinHash: 'hash:4821', role: CASHIER_ROLE },
  ];
});

describe('sign-in', () => {
  it('rejects the old built-in passwords', async () => {
    for (const password of ['1234', 'AdminPassword2026!', 'Cashier2026!']) {
      const res = await attempt(() => login(null, form({ email: 'owner@example.com', password, loginType: 'admin' })));
      expect(res.redirect).toBeUndefined();
      expect(res.error).toBeTruthy();
    }
  });

  it('sends the admin to the admin panel and keeps them off the cashier screen', async () => {
    const ok = await attempt(() => login(null, form({ email: 'owner@example.com', password: 'Str0ngPass!', loginType: 'admin' })));
    expect(ok.redirect).toBe('/admin/dashboard');
    const pos = await attempt(() => login(null, form({ email: 'owner@example.com', password: 'Str0ngPass!', loginType: 'pos' })));
    expect(pos.redirect).toBeUndefined();
    expect(pos.error).toContain('لوحة الإدارة');
  });

  it('keeps cashiers out of the admin panel', async () => {
    const res = await attempt(() => login(null, form({ email: 'cashier-x@cashier.ghazal.local', password: '4821', loginType: 'admin' })));
    expect(res.error).toContain('للكاشير فقط');
  });
});

describe('cashier PIN sign-in', () => {
  it('lists cashier accounts only, without emails', async () => {
    const list = await getPOSActiveEmployees();
    expect(list.map((e) => e.name)).toEqual(['سارة']);
    expect(list[0].email).toBe('');
    expect(db.findManyWhere.role.name.equals).toBe('CASHIER');
  });

  it('accepts the cashier PIN, refuses the old 1234 and refuses admin accounts', async () => {
    expect((await switchCashierEmployee('cash-1', '1234')).success).toBe(false);
    expect((await switchCashierEmployee('cash-1', '4821')).success).toBe(true);
    const admin = await switchCashierEmployee('admin-1', 'Str0ngPass!');
    expect(admin.success).toBe(false);
  });
});

describe('adding employees', () => {
  it('adds a cashier with a name and PIN only', async () => {
    const res = await createEmployee({ name: 'ليلى', email: '', pin: '5566', roleId: CASHIER_ROLE.id, isActive: true });
    expect(res.success).toBe(true);
    expect(db.created[0].email).toMatch(/@cashier\.ghazal\.local$/);
    expect(db.created[0].pinHash).toBe('hash:5566');
  });

  it('requires a PIN for cashiers and an email and password for admins, with no defaults', async () => {
    expect((await createEmployee({ name: 'x', email: '', roleId: CASHIER_ROLE.id, isActive: true })).success).toBe(false);
    expect((await createEmployee({ name: 'x', email: '', password: 'Str0ngPass!', roleId: ADMIN_ROLE.id, isActive: true })).success).toBe(false);
    expect((await createEmployee({ name: 'x', email: 'a@example.com', roleId: ADMIN_ROLE.id, isActive: true })).success).toBe(false);
    const ok = await createEmployee({ name: 'x', email: 'a@example.com', password: 'Str0ngPass!', roleId: ADMIN_ROLE.id, isActive: true });
    expect(ok.success).toBe(true);
    expect(db.created.every((e) => e.passwordHash !== 'hash:1234' && e.pinHash !== 'hash:1234')).toBe(true);
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/db';
import { generateSessionToken, hashSessionToken, validateSessionToken } from '@/lib/auth';

vi.mock('@/lib/db', () => ({
  prisma: {
    session: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));
vi.mock('next/headers', () => ({ cookies: vi.fn() }));

const sessionStore = prisma.session as unknown as {
  findUnique: ReturnType<typeof vi.fn>;
  updateMany: ReturnType<typeof vi.fn>;
  deleteMany: ReturnType<typeof vi.fn>;
};
const HOUR = 60 * 60 * 1000;

describe('admin idle session', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T12:00:00.000Z'));
    vi.clearAllMocks();
    sessionStore.updateMany.mockResolvedValue({ count: 1 });
    sessionStore.deleteMany.mockResolvedValue({ count: 1 });
  });

  afterAll(() => vi.useRealTimers());

  it('renews the session one hour from the latest authenticated request', async () => {
    const token = generateSessionToken('ADMIN');
    const session = {
      id: hashSessionToken(token),
      employeeId: 'admin-1',
      createdAt: new Date(Date.now() - 10 * HOUR),
      lastActivityAt: new Date(Date.now() - HOUR + 1000),
      expiresAt: new Date(Date.now() + 1000),
      employee: { isActive: true, role: { name: 'ADMIN' } },
    };
    sessionStore.findUnique.mockResolvedValue(session);

    const result = await validateSessionToken(token);

    expect(result).not.toBeNull();
    expect(result?.expiresAt).toEqual(new Date(Date.now() + HOUR));
    expect(sessionStore.updateMany).toHaveBeenCalledWith({
      where: { id: session.id },
      data: { lastActivityAt: new Date(), expiresAt: new Date(Date.now() + HOUR) },
    });
  });

  it('rejects a session at exactly one hour of inactivity', async () => {
    const token = generateSessionToken('ADMIN');
    const session = {
      id: hashSessionToken(token),
      employeeId: 'admin-1',
      createdAt: new Date(Date.now() - 2 * HOUR),
      lastActivityAt: new Date(Date.now() - HOUR),
      expiresAt: new Date(Date.now() + 1000),
      employee: { isActive: true, role: { name: 'ADMIN' } },
    };
    sessionStore.findUnique.mockResolvedValue(session);

    expect(await validateSessionToken(token)).toBeNull();
    expect(sessionStore.deleteMany).toHaveBeenCalledWith({ where: { id: session.id } });
    expect(sessionStore.updateMany).not.toHaveBeenCalled();
  });

  it('does not recreate a missing session from an old token', async () => {
    sessionStore.findUnique.mockResolvedValue(null);
    expect(await validateSessionToken(generateSessionToken('ADMIN'))).toBeNull();
  });
});

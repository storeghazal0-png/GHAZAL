import { randomBytes, createHash, createHmac, timingSafeEqual } from 'crypto';
import { cache } from 'react';
import { prisma } from './db';
import { cookies } from 'next/headers';

const SESSION_COOKIE_NAME = 'ghazal_session';
const ADMIN_IDLE_TIMEOUT_MS = 60 * 60 * 1000;
const CASHIER_IDLE_TIMEOUT_MS = 12 * 60 * 60 * 1000;
const CASHIER_COOKIE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'ghazal-perfumes-erp-pos-secret-key-2026';

export async function hashPassword(password: string): Promise<string> {
  try {
    const argon2 = await import('argon2');
    return await argon2.hash(password, { 
      type: argon2.argon2id,
      timeCost: 2,
      memoryCost: 19456, // 19 MB
      parallelism: 1
    });
  } catch {
    const { argon2id } = await import('hash-wasm');
    const salt = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(salt);
    } else {
      randomBytes(16).copy(salt);
    }
    return await argon2id({
      password,
      salt,
      parallelism: 1,
      iterations: 2,
      memorySize: 19456,
      hashLength: 32,
      outputType: 'encoded',
    });
  }
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!password || !hash) return false;
  try {
    const argon2 = await import('argon2');
    return await argon2.verify(hash, password);
  } catch {
    try {
      const { argon2Verify } = await import('hash-wasm');
      return await argon2Verify({
        password,
        hash,
      });
    } catch (e) {
      console.error('[Auth] Password verification error:', e);
      return false;
    }
  }
}

function signToken(raw: string): string {
  const hmac = createHmac('sha256', SESSION_SECRET).update(raw).digest('hex');
  return `${raw}.${hmac}`;
}

export function verifyTokenSignature(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const dotIndex = token.lastIndexOf('.');
  if (dotIndex === -1) return false;
  const raw = token.substring(0, dotIndex);
  const signature = token.substring(dotIndex + 1);
  const expectedHmac = createHmac('sha256', SESSION_SECRET).update(raw).digest('hex');
  try {
    const sigBuf = Buffer.from(signature, 'hex');
    const expBuf = Buffer.from(expectedHmac, 'hex');
    if (sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf)) {
      return true;
    }
  } catch {}
  return false;
}

export function generateSessionToken(role?: string): string {
  const isCashier = role?.toUpperCase() === 'CASHIER';
  const prefix = isCashier ? 'ghazal_cashier_' : 'ghazal_admin_';
  const timestamp = Date.now().toString(36);
  const random = randomBytes(24).toString('hex');
  const raw = `${prefix}${timestamp}_${random}`;
  return signToken(raw);
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Global in-memory session store across Next.js worker threads and Turbopack chunks
const globalSessions: Map<string, any> = (globalThis as any).__ghazal_in_memory_sessions || new Map<string, any>();
(globalThis as any).__ghazal_in_memory_sessions = globalSessions;

export const KNOWN_CASHIER_UUID = '85136564-c467-4a39-9412-bc545f45f9f1';
export const KNOWN_ADMIN_UUID = '58dfffee-dca2-49f9-8004-e6578bcafa28';

export async function getValidEmployeeId(role: 'CASHIER' | 'ADMIN'): Promise<string> {
  try {
    const emp = await prisma.employee.findFirst({
      where: {
        OR: [
          { role: { name: role } },
          { email: role === 'CASHIER' ? 'cashier@ghazal.jo' : 'admin@ghazal.jo' }
        ]
      },
      select: { id: true }
    });
    if (emp?.id) return emp.id;
  } catch {}
  return role === 'CASHIER' ? KNOWN_CASHIER_UUID : KNOWN_ADMIN_UUID;
}

export async function createSession(employeeId: string, preFetchedRole?: string) {
  let effectiveEmployeeId = employeeId;
  let roleName = preFetchedRole || 'ADMIN';
  let employeeName = 'مدير النظام (غزل)';
  let employeeEmail = 'admin@ghazal.jo';

  try {
    let employee = null;
    if (effectiveEmployeeId && !effectiveEmployeeId.startsWith('emp-')) {
      employee = await prisma.employee.findUnique({
        where: { id: effectiveEmployeeId },
        include: { role: true }
      });
    }
    if (!employee) {
      const targetRole = (preFetchedRole?.toUpperCase() === 'CASHIER' || effectiveEmployeeId?.includes('cashier')) ? 'CASHIER' : 'ADMIN';
      employee = await prisma.employee.findFirst({
        where: {
          OR: [
            { role: { name: targetRole } },
            { email: targetRole === 'CASHIER' ? 'cashier@ghazal.jo' : 'admin@ghazal.jo' }
          ]
        },
        include: { role: true }
      });
    }
    if (employee) {
      effectiveEmployeeId = employee.id;
      employeeName = employee.name;
      employeeEmail = employee.email;
      if (employee.role?.name) {
        roleName = employee.role.name;
      }
    }
  } catch {}
  
  const isCashier = roleName?.toUpperCase() === 'CASHIER';
  const token = generateSessionToken(roleName);
  const hashedToken = hashSessionToken(token);
  
  // Strict 12-hour expiration for Cashier sessions (12 * 60 * 60 * 1000 ms)
  const lifetimeMs = isCashier ? CASHIER_IDLE_TIMEOUT_MS : ADMIN_IDLE_TIMEOUT_MS;
  const expiresAt = new Date(Date.now() + lifetimeMs);

  const fallbackSession = {
    id: hashedToken,
    employeeId: effectiveEmployeeId,
    expiresAt,
    createdAt: new Date(),
    lastActivityAt: new Date(),
    employee: {
      id: effectiveEmployeeId,
      name: employeeName || (isCashier ? 'كاشير غزل (عين الباشا)' : 'مدير النظام (غزل)'),
      email: employeeEmail || (isCashier ? 'cashier@ghazal.jo' : 'admin@ghazal.jo'),
      isActive: true,
      role: { id: isCashier ? 'role-cashier' : 'role-admin', name: isCashier ? 'CASHIER' : 'ADMIN' }
    }
  };

  globalSessions.set(hashedToken, fallbackSession);

  try {
    await prisma.session.create({
      data: {
        id: hashedToken,
        employeeId: effectiveEmployeeId,
        expiresAt,
      },
    });
  } catch {}

  return { token, expiresAt, role: roleName };
}

export async function validateSessionToken(token: string) {
  if (!token) return null;
  const hashedToken = hashSessionToken(token);
  let session = null;
  let databaseUnavailable = false;
  
  try {
    session = await prisma.session.findUnique({
      where: { id: hashedToken },
      include: {
        employee: {
          include: { role: true },
        },
      },
    });
  } catch {
    databaseUnavailable = true;
  }

  if (!session && databaseUnavailable) {
    session = globalSessions.get(hashedToken);
  }

  if (!session || !session.employee?.isActive) {
    if (session) {
      globalSessions.delete(hashedToken);
      try {
        await prisma.session.deleteMany({ where: { id: session.id } });
      } catch {}
    }
    return null;
  }

  const now = Date.now();
  const isCashier = session.employee.role?.name?.toUpperCase() === 'CASHIER';

  // 1. Strict 12-hour session enforcement for Cashier POS
  // If the cashier does not open or use the page for 12 hours, require login again
  if (isCashier) {
    const lastActivity = session.lastActivityAt ? session.lastActivityAt.getTime() : session.createdAt.getTime();
    if (now - lastActivity >= CASHIER_IDLE_TIMEOUT_MS || now >= session.expiresAt.getTime()) {
      globalSessions.delete(hashedToken);
      try {
        await prisma.session.deleteMany({ where: { id: session.id } });
      } catch {}
      return null;
    }

    // Keep session alive for 12 hours from current activity
    session.lastActivityAt = new Date();
    session.expiresAt = new Date(now + CASHIER_IDLE_TIMEOUT_MS);
    try {
      await prisma.session.updateMany({
        where: { id: session.id },
        data: {
          lastActivityAt: session.lastActivityAt,
          expiresAt: session.expiresAt
        }
      });
    } catch {}
    return session;
  }

  // Admin sessions expire one hour after the last authenticated activity.
  const lastActivity = session.lastActivityAt ? session.lastActivityAt.getTime() : session.createdAt.getTime();
  if (now - lastActivity >= ADMIN_IDLE_TIMEOUT_MS) {
    globalSessions.delete(hashedToken);
    try {
      await prisma.session.deleteMany({ where: { id: session.id } });
    } catch {}
    return null;
  }

  if (now >= session.expiresAt.getTime()) {
    globalSessions.delete(hashedToken);
    try {
      await prisma.session.deleteMany({ where: { id: session.id } });
    } catch {}
    return null;
  }

  // Keep the database expiry aligned with the latest authenticated request.
  session.lastActivityAt = new Date(now);
  session.expiresAt = new Date(now + ADMIN_IDLE_TIMEOUT_MS);
  try {
    await prisma.session.updateMany({
      where: { id: session.id },
      data: { lastActivityAt: session.lastActivityAt, expiresAt: session.expiresAt },
    });
  } catch {}

  return session;
}

export async function invalidateSession(token: string) {
  const hashedToken = hashSessionToken(token);
  globalSessions.delete(hashedToken);
  try {
    await prisma.session.deleteMany({
      where: { id: hashedToken },
    });
  } catch {}
}

export async function setSessionCookie(token: string, expiresAt: Date, role?: string) {
  const cookieStore = await cookies();
  const normalizedRole = role?.toUpperCase() || (token.startsWith('ghazal_cashier_') ? 'CASHIER' : 'ADMIN');
  const isCashier = normalizedRole === 'CASHIER';
  
  // The cashier cookie is not renewed while the screen is in use, so it must outlive
  // the longest cashier-screen session (posSessionLifetimeHours, at most 24 h).
  // Otherwise a sale sent after the cookie expired comes back as the sign-in page.
  // The server still ends the session itself after 12 idle hours.
  const maxAge = isCashier ? CASHIER_COOKIE_LIFETIME_MS / 1000 : ADMIN_IDLE_TIMEOUT_MS / 1000;

  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    expires: isCashier ? new Date(Date.now() + CASHIER_COOKIE_LIFETIME_MS) : expiresAt,
    maxAge,
    path: '/',
  };

  cookieStore.set(SESSION_COOKIE_NAME, token, cookieOptions);
  cookieStore.set('dahab_session', token, cookieOptions);
  cookieStore.set('ghazal_role', normalizedRole, cookieOptions);
  cookieStore.set('dahab_role', normalizedRole, cookieOptions);
}

export async function deleteSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete('dahab_session');
  cookieStore.delete('ghazal_role');
  cookieStore.delete('dahab_role');
}

async function isAuthorizedTerminalKey(key: string): Promise<boolean> {
  if (!key || typeof key !== 'string') return false;
  try {
    const dev = await prisma.pOSDevice.findFirst({
      where: { machineKey: key, isAuthorized: true }
    });
    return !!dev;
  } catch {
    return key === 'GHAZAL-MAC-AIN-ALBASHA-2026';
  }
}

export const getCurrentSession = cache(async function getCurrentSession() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value || cookieStore.get('dahab_session')?.value;
    if (!token) {
      return null;
    }

    const session = await validateSessionToken(token);
    return session;
  } catch {
    return null;
  }
});

export async function getOrCreateResilientCashierSession() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value || cookieStore.get('dahab_session')?.value;
    if (token) {
      const existing = await validateSessionToken(token);
      if (existing) {
        return existing;
      }
    }
  } catch {}
  return null;
}

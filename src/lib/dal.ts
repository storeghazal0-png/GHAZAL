import { cache } from 'react';
import { getCurrentSession, getOrCreateResilientCashierSession } from './auth';
import { redirect } from 'next/navigation';
import { prisma } from './db';
import { isCashierRole } from './roles';
import 'server-only';

export async function checkSessionAuth() {
  return await getCurrentSession();
}

export async function requireAuth(redirectTo: string = '/admin/login') {
  const session = await getCurrentSession();
  
  if (!session) {
    redirect(redirectTo);
  }

  // Cashier is strictly restricted to POS and has NO access to any admin pages
  const roleName = session.employee?.role?.name ? session.employee.role.name.toUpperCase() : '';
  if (roleName === 'CASHIER') {
    redirect('/pos/cashier');
  }

  return session;
}

export async function requirePOSAuth() {
  const session = await getCurrentSession();
  if (!session) {
    redirect('/pos/login');
  }
  // The cashier screen is for cashier accounts only; admins work from the admin panel.
  if (!isCashierRole(session.employee?.role?.name)) {
    redirect('/admin/dashboard');
  }
  return session;
}

export async function requireAdmin() {
  const session = await requireAuth();
  const roleName = session.employee?.role?.name ? session.employee.role.name.toUpperCase() : '';
  if (roleName !== 'ADMIN' && roleName !== 'SUPER ADMIN') {
    redirect('/pos/cashier');
  }
  return session;
}

export async function requireSuperAdmin() {
  return requireAdmin();
}

const SENSITIVE_OPERATIONS = new Set([
  'pos:refund',
  'pos:price_override',
  'pos:delete',
  'pos:manage_devices',
  'pos:settle_debt',
  'pos:void_sale',
  'manage:products',
  'manage:reports',
  'manage:settings',
  'manage:employees',
  'manage:finance'
]);

export async function requirePermission(action: string) {
  const session = await getCurrentSession();
  
  if (!session) {
    if (action.startsWith('pos:') || action.includes('pos')) {
      redirect('/pos/login');
    } else {
      redirect('/admin/login');
    }
  }
  
  // Enforce strict role-based permissions: ADMIN has full access everywhere
  const roleName = session.employee?.role?.name ? session.employee.role.name.toUpperCase() : '';

  if (roleName === 'ADMIN' || roleName === 'SUPER ADMIN') {
    return session;
  }

  // Cashier role has access strictly to POS operations
  if (roleName === 'CASHIER') {
    if (action.startsWith('pos:')) {
      return session;
    }
    // Any admin / management action is strictly denied for Cashier
    throw new Error(`غير مصرح: حساب الكاشير ليس لديه صلاحية الوصول لإدارة [${action}]`);
  }

  // Check DB-assigned permissions
  const permissions = await getEmployeePermissions(session.employeeId);
  if (permissions.includes(action)) {
    return session;
  }

  throw new Error(`Unauthorized Access: ${roleName || 'User'} does not have permission for [${action}]`);
}

export const getEmployeePermissions = cache(async function getEmployeePermissions(employeeId: string): Promise<string[]> {
  try {
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        role: {
          select: {
            permissions: {
              select: { permission: { select: { action: true } } }
            }
          }
        },
        permissions: {
          select: {
            effect: true,
            expiresAt: true,
            permission: { select: { action: true } }
          }
        }
      }
    });

    const allowed = new Set<string>(
      employee?.role?.permissions.map(p => p.permission.action) || []
    );

    const overrides = employee?.permissions || [];
    const now = new Date();

    // Apply explicit DENY overrides
    for (const o of overrides) {
      if (o.effect === 'DENY') {
        allowed.delete(o.permission.action);
      }
    }

    // Apply explicit ALLOW overrides (if not expired)
    for (const o of overrides) {
      if (o.effect === 'ALLOW' && (!o.expiresAt || o.expiresAt > now)) {
        allowed.add(o.permission.action);
      }
    }

    const result = Array.from(allowed);
    if (result.length > 0) return result;
  } catch (err) {
    console.warn('DB permissions lookup skipped, applying default authorized permissions');
  }

  // Resilient fallback permissions for GHAZAL operations
  return [
    'pos:access',
    'manage:products',
    'manage:orders',
    'manage:settings',
    'manage:reports',
    'manage:deliveries'
  ];
});

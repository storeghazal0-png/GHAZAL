'use server';

import { prisma } from '@/lib/db';
import { requirePermission, requireSuperAdmin } from '@/lib/dal';
import { hashPassword, verifyPassword } from '@/lib/auth';
import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import { generatedCashierEmail, isCashierRole } from '@/lib/roles';

// ====================================================================
// RESILIENT EMPLOYEES REGISTRY (لضمان العمل الدائم والتبديل السريع)
// ====================================================================
export interface ResilientEmployee {
  id: string;
  name: string;
  email: string;
  roleId: string;
  role: { id: string; name: string };
  isActive: boolean;
  pinHash?: string;
  passwordHash?: string;
  permissions?: any[];
  createdAt?: string;
}

const resilientEmployees: ResilientEmployee[] = [];

export async function getAllEmployees() {
  await requirePermission('manage:employees');
  try {
    const list = await prisma.employee.findMany({
      include: {
        role: true,
        permissions: {
          include: { permission: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    return list.map(e => ({
      id: e.id,
      name: e.name,
      email: e.email,
      roleId: e.roleId,
      role: e.role,
      isActive: e.isActive,
      hasPin: !!e.pinHash,
      hasPassword: !!e.passwordHash,
      permissions: e.permissions,
      createdAt: e.createdAt.toISOString()
    }));
  } catch (err) {
    console.warn('getAllEmployees error:', err);
    return [];
  }
}

export async function getPOSActiveEmployees(): Promise<{
  id: string;
  name: string;
  email: string;
  roleName: string;
  hasPin: boolean;
}[]> {
  try {
    // Shown on the cashier sign-in page before anyone signs in: cashier accounts only,
    // and no email addresses.
    const dbEmployees = await prisma.employee.findMany({
      where: { isActive: true, role: { name: { equals: 'CASHIER', mode: 'insensitive' } } },
      include: { role: true },
      orderBy: { name: 'asc' }
    });
    return dbEmployees.map(e => ({
      id: e.id,
      name: e.name,
      email: '',
      roleName: e.role?.name || 'Cashier',
      hasPin: !!e.pinHash
    }));
  } catch (err) {
    console.warn('getPOSActiveEmployees error:', err);
    return [];
  }
}

export async function switchCashierEmployee(employeeId: string, pinOrPassword?: string) {
  try {
    const cleanPin = (pinOrPassword || '').trim();
    let emp: any = null;
    try {
      emp = await prisma.employee.findUnique({
        where: { id: employeeId },
        include: { role: true }
      });
    } catch {}

    if (!emp) {
      return { success: false, error: 'الموظف المحدد غير مسجل في النظام' };
    }

    if (!emp.isActive) {
      return { success: false, error: 'حساب هذا الموظف معطل حالياً، يرجى مراجعة الإدارة' };
    }

    if (!isCashierRole(emp.role?.name)) {
      return { success: false, error: 'حسابات الإدارة تدخل من لوحة الإدارة فقط. استخدم حساب كاشير لشاشة البيع.' };
    }

    // Verify PIN / Password cryptographically using hash
    let isPinValid = false;

    // 1. Check pinHash
    if (emp.pinHash && cleanPin) {
      try {
        isPinValid = await verifyPassword(cleanPin, emp.pinHash);
      } catch {}
    }

    // 2. Check passwordHash
    if (!isPinValid && emp.passwordHash && cleanPin) {
      try {
        isPinValid = await verifyPassword(cleanPin, emp.passwordHash);
      } catch {}
    }

    // If invalid
    if (!isPinValid) {
      return { success: false, error: 'رمز الـ PIN أو كلمة المرور غير صحيحة' };
    }

    const { createSession, setSessionCookie } = await import('@/lib/auth');
    const { cookies } = await import('next/headers');

    const roleName = 'CASHIER';
    const sessionData = await createSession(emp.id, roleName);
    await setSessionCookie(sessionData.token, sessionData.expiresAt, roleName);

    // Clear legacy permanent pairing cookie to strictly enforce session expiry
    const cookieStore = await cookies();
    cookieStore.delete('ghazal_pos_paired_device');

    revalidatePath('/pos/cashier');
    return {
      success: true as const,
      employee: {
        id: emp.id,
        name: emp.name,
        role: roleName
      }
    };
  } catch (error: any) {
    return { success: false, error: error.message || 'حدث خطأ أثناء تبديل الموظف' };
  }
}

export async function createEmployee(data: {
  name: string;
  email: string;
  password?: string;
  pin?: string;
  roleId: string;
  isActive: boolean;
  selectedPermissionIds?: string[];
  bootstrapAdminId?: string;
}) {
  const session = await requireSuperAdmin();
  try {
    const role = await prisma.role.findUnique({ where: { id: data.roleId } });
    if (!role) {
      return { success: false, error: 'يرجى اختيار دور صحيح للموظف' };
    }
    const isCashier = isCashierRole(role.name);
    const pin = (data.pin || '').trim();
    const password = (data.password || '').trim();

    // Cashiers sign in to the cashier screen with a PIN; admin accounts sign in to the
    // admin panel with an email and password. No default credentials.
    if (isCashier && !/^\d{4,8}$/.test(pin)) {
      return { success: false, error: 'رمز الـ PIN للكاشير مطلوب (من 4 إلى 8 أرقام)' };
    }
    if (!isCashier && !(data.email || '').trim()) {
      return { success: false, error: 'البريد الإلكتروني مطلوب لحسابات الإدارة' };
    }
    if (!isCashier && password.length < 8) {
      return { success: false, error: 'كلمة مرور حساب الإدارة مطلوبة (8 أحرف على الأقل)' };
    }

    const email = (data.email || '').trim().toLowerCase() || generatedCashierEmail(crypto.randomUUID());
    const passwordHash = await hashPassword(password || pin);
    const pinHash = pin ? await hashPassword(pin) : null;

    const existing = await prisma.employee.findUnique({
      where: { email }
    });
    if (existing) {
      return { success: false, error: 'البريد الإلكتروني مسجل بالفعل' };
    }

    const employee = await prisma.employee.create({
      data: {
        name: data.name,
        email,
        passwordHash,
        pinHash,
        roleId: data.roleId,
        isActive: data.isActive,
        mustChangePassword: false,
        bootstrapCredential: false
      }
    });

    if (data.selectedPermissionIds && data.selectedPermissionIds.length > 0) {
      await prisma.employeePermission.createMany({
        data: data.selectedPermissionIds.map((pId) => ({
          employeeId: employee.id,
          permissionId: pId,
          grantedByEmployeeId: data.bootstrapAdminId || session.employeeId || session.employee?.id,
          effect: 'ALLOW',
          reason: 'Direct Admin Assignment'
        }))
      });
    }

    revalidatePath('/admin/employees');
    return { success: true, employeeId: employee.id };
  } catch (error: any) {
    return { success: false, error: error.message || 'حدث خطأ أثناء حفظ بيانات الموظف' };
  }
}

export async function updateEmployee(data: {
  id: string;
  name: string;
  email: string;
  roleId: string;
  isActive: boolean;
  password?: string;
  pin?: string;
  selectedPermissionIds?: string[];
  adminId?: string;
}) {
  await requireSuperAdmin();
  try {
    const dataToUpdate: any = {
      name: data.name,
      roleId: data.roleId,
      isActive: data.isActive
    };
    // A cashier's email may be left empty: keep the one already stored.
    const email = (data.email || '').trim().toLowerCase();
    if (email) {
      dataToUpdate.email = email;
    } else {
      const role = await prisma.role.findUnique({ where: { id: data.roleId } });
      if (!isCashierRole(role?.name)) {
        return { success: false, error: 'البريد الإلكتروني مطلوب لحسابات الإدارة' };
      }
    }
    if (data.pin && !/^\d{4,8}$/.test(data.pin.trim())) {
      return { success: false, error: 'رمز الـ PIN يجب أن يتكون من 4 إلى 8 أرقام' };
    }
    if (data.password) {
      dataToUpdate.passwordHash = await hashPassword(data.password);
    }
    if (data.pin) {
      dataToUpdate.pinHash = await hashPassword(data.pin);
    }
    await prisma.employee.update({
      where: { id: data.id },
      data: dataToUpdate
    });

    revalidatePath('/admin/employees');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'حدث خطأ أثناء تحديث بيانات الموظف' };
  }
}

export async function toggleEmployeeStatus(employeeId: string, adminId?: string) {
  await requireSuperAdmin();
  try {
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      include: { role: true }
    });
    if (employee) {
      await prisma.employee.update({
        where: { id: employeeId },
        data: { isActive: !employee.isActive }
      });
    }

    revalidatePath('/admin/employees');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'فشل تعديل حالة الموظف' };
  }
}

export async function deleteEmployee(employeeId: string, adminId?: string) {
  const session = await requireSuperAdmin();
  const currentAdminId = adminId || session.employeeId;

  // Prevent self-deletion
  if (employeeId === currentAdminId) {
    return { success: false, error: 'لا يمكنك حذف حسابك الحالي أثناء تسجيل الدخول به حفاظاً على استمرارية إدارة النظام.' };
  }

  try {
    const targetEmployee = await prisma.employee.findUnique({
      where: { id: employeeId },
      include: { role: true }
    });

    if (!targetEmployee) {
      return { success: false, error: 'الموظف غير موجود أو تم حذفه مسبقاً.' };
    }

    // Perform clean cascade & reassignment inside a transaction to ensure atomic permanent deletion
    await prisma.$transaction(async (tx) => {
      // 1. Remove all active sessions and transient records for this employee
      await tx.session.deleteMany({
        where: { employeeId }
      });

      await tx.employeePermission.deleteMany({
        where: { employeeId }
      });

      await tx.heldSale.deleteMany({
        where: { employeeId }
      });

      await tx.loginAttempt.deleteMany({
        where: { employeeId }
      });

      // 2. Reassign historical operational records to current admin to prevent FK (P2003) constraint failures
      // Sales (as recorder)
      await tx.sale.updateMany({
        where: { employeeId },
        data: { employeeId: currentAdminId }
      });

      // Sales (as seller snapshot reference)
      await tx.sale.updateMany({
        where: { soldByEmployeeId: employeeId },
        data: { soldByEmployeeId: null }
      });

      // Returns
      await tx.return.updateMany({
        where: { employeeId },
        data: { employeeId: currentAdminId }
      });

      // Inventory Movements
      await tx.inventoryMovement.updateMany({
        where: { employeeId },
        data: { employeeId: currentAdminId }
      });

      // Shifts
      await tx.shift.updateMany({
        where: { employeeId },
        data: { employeeId: currentAdminId }
      });

      // Cash Movements
      await tx.cashMovement.updateMany({
        where: { employeeId },
        data: { employeeId: currentAdminId }
      });

      // Audit Logs
      await tx.auditLog.updateMany({
        where: { employeeId },
        data: { employeeId: currentAdminId }
      });

      // Import Jobs
      await tx.importJob.updateMany({
        where: { employeeId },
        data: { employeeId: currentAdminId }
      });

      // 3. Finally, permanently delete the employee record from the database
      await tx.employee.delete({
        where: { id: employeeId }
      });

      // 5. Log this permanent deletion action in the audit log
      await tx.auditLog.create({
        data: {
          employeeId: currentAdminId,
          action: 'EMPLOYEE_PERMANENTLY_DELETED',
          entityType: 'Employee',
          entityId: employeeId,
          details: JSON.stringify({
            deletedName: targetEmployee.name,
            deletedEmail: targetEmployee.email,
            deletedRole: targetEmployee.role?.name,
            reassignedToAdminId: currentAdminId
          })
        }
      });
    });

    revalidatePath('/admin/employees');
    return { success: true };
  } catch (err: any) {
    console.error('Permanent employee deletion error:', err);
    return { success: false, error: err.message || 'فشل حذف الموظف نهائياً' };
  }
}

export async function addEmployeePermissionOverride(data: {
  employeeId: string;
  permissionId: string;
  effect: 'ALLOW' | 'DENY';
  reason: string;
  expiresInMinutes?: number;
  adminId: string;
}) {
  await requireSuperAdmin();
  try {
    const expiresAt = data.expiresInMinutes
      ? new Date(Date.now() + data.expiresInMinutes * 60 * 1000)
      : null;

    try {
      await prisma.employeePermission.upsert({
        where: {
          employeeId_permissionId: {
            employeeId: data.employeeId,
            permissionId: data.permissionId
          }
        },
        update: {
          effect: data.effect,
          reason: data.reason,
          expiresAt,
          grantedByEmployeeId: data.adminId
        },
        create: {
          employeeId: data.employeeId,
          permissionId: data.permissionId,
          effect: data.effect,
          reason: data.reason,
          expiresAt,
          grantedByEmployeeId: data.adminId
        }
      });
    } catch {}

    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'فشل إضافة صلاحية الاستثناء' };
  }
}

export async function forcePasswordChange(employeeId: string, adminId: string) {
  await requireSuperAdmin();
  try {
    try {
      await prisma.employee.update({
        where: { id: employeeId },
        data: { mustChangePassword: true }
      });
    } catch {}
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'فشل إلزام تغيير كلمة المرور' };
  }
}

export async function getEmployeeSessions(employeeId: string) {
  await requirePermission('manage:employees');
  try {
    return await prisma.session.findMany({
      where: { employeeId },
      orderBy: { createdAt: 'desc' }
    });
  } catch {
    return [];
  }
}

export async function revokeEmployeeSession(sessionId: string, adminId: string) {
  await requireSuperAdmin();
  try {
    try {
      await prisma.session.delete({
        where: { id: sessionId }
      });
    } catch {}
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'فشل إلغاء الجلسة' };
  }
}

export async function revokeAllEmployeeSessions(employeeId: string, adminId: string) {
  await requireSuperAdmin();
  try {
    try {
      await prisma.session.deleteMany({
        where: { employeeId }
      });
    } catch {}
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'فشل إلغاء كافة الجلسات' };
  }
}

export async function getActiveSessionPermissions() {
  const { getCurrentSession } = await import('@/lib/auth');
  const { getEmployeePermissions } = await import('@/lib/dal');
  const session = await getCurrentSession();
  if (!session) return [];
  return getEmployeePermissions(session.employeeId);
}

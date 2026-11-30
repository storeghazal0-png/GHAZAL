import React from 'react';
import { requireAuth } from '@/lib/dal';
import { prisma } from '@/lib/db';
import { AdminSidebar } from '@/components/AdminSidebar';
import AdminEmployeesClient, { EmployeeItem, EmployeeRole } from './AdminEmployeesClient';

export const metadata = {
  title: 'إدارة المسؤولين والموظفين | لوحة تحكم غزل',
  description: 'إدارة حسابات الأدمن وكاشير نقطة البيع وتعيين الصلاحيات وكلمات المرور',
};

export default async function AdminEmployeesPage() {
  const session = await requireAuth();

  // 1. Fetch only ADMIN and CASHIER roles
  let roles: EmployeeRole[] = [];
  try {
    let adminRole = await prisma.role.findFirst({ where: { name: 'ADMIN' } });
    let cashierRole = await prisma.role.findFirst({ where: { name: 'CASHIER' } });

    if (!adminRole) {
      adminRole = await prisma.role.create({
        data: {
          name: 'ADMIN',
          description: 'أدمن - له كامل الصلاحيات في لوحة الإدارة والكاشير وكافة أقسام النظام',
        },
      });
    }

    if (!cashierRole) {
      cashierRole = await prisma.role.create({
        data: {
          name: 'CASHIER',
          description: 'كاشير - صلاحية نقطة البيع والكاش فقط وليس له صلاحية على صفحات الإدارة',
        },
      });
    }

    roles = [
      {
        id: adminRole.id,
        name: 'ADMIN',
        description: 'أدمن - له كامل الصلاحيات في لوحة الإدارة والكاشير وكافة أقسام النظام',
      },
      {
        id: cashierRole.id,
        name: 'CASHIER',
        description: 'كاشير - صلاحية نقطة البيع والكاش فقط وليس له صلاحية على صفحات الإدارة',
      },
    ];
  } catch (err) {
    console.warn('Prisma roles fetch error:', err);
    roles = [
      { id: 'role-admin', name: 'ADMIN', description: 'أدمن - صلاحية كاملة في كل مكان' },
      { id: 'role-cashier', name: 'CASHIER', description: 'كاشير - صلاحية الكاش فقط دون لوحة الإدارة' },
    ];
  }

  // 2. Fetch all employees
  let employees: EmployeeItem[] = [];
  try {
    const list = await prisma.employee.findMany({
      include: {
        role: true,
      },
      orderBy: { createdAt: 'desc' }
    });

    employees = list.map(e => ({
      id: e.id,
      name: e.name,
      email: e.email,
      roleId: e.roleId,
      role: {
        id: e.role?.id || e.roleId,
        name: e.role?.name || 'ADMIN',
        description: e.role?.description || null
      },
      isActive: e.isActive,
      hasPin: Boolean(e.pinHash),
      hasPassword: Boolean(e.passwordHash),
      createdAt: e.createdAt.toISOString()
    }));
  } catch (err) {
    console.warn('Prisma employees query error:', err);
  }

  return (
    <div className="flex flex-col md:flex-row min-h-screen bg-[var(--color-ivory-100)]" dir="rtl">
      <AdminSidebar employeeName={session.employee.name} roleName={session?.employee?.role?.name || "ADMIN"} />
      <main className="flex-1 overflow-y-auto w-full">
        <AdminEmployeesClient
          initialEmployees={employees}
          roles={roles}
          currentEmployeeId={session.employeeId}
        />
      </main>
    </div>
  );
}

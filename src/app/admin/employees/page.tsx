import React from 'react';
import { requireAuth } from '@/lib/dal';
import { prisma } from '@/lib/db';
import { AdminSidebar } from '@/components/AdminSidebar';
import AdminEmployeesClient, { EmployeeItem, EmployeeRole } from './AdminEmployeesClient';

export const metadata = {
  title: 'إدارة المسؤولين والموظفين | لوحة تحكم غزل',
  description: 'إدارة حسابات الأدمن الرئيسي والأدمن التشغيلي وكاشير نقطة البيع وتعيين الصلاحيات وكلمات المرور',
};

export default async function AdminEmployeesPage() {
  const session = await requireAuth();

  // 1. Fetch all roles (ensure Super Admin, Operations Admin, and Cashier exist)
  let roles: EmployeeRole[] = [];
  try {
    const dbRoles = await prisma.role.findMany({
      orderBy: { name: 'asc' }
    });
    roles = dbRoles.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description
    }));

    // Seed missing standard roles if needed
    const hasAdmin = roles.some(r => r.name.toUpperCase() === 'ADMIN' || r.name === 'Admin');
    const hasOps = roles.some(r => r.name.toUpperCase() === 'OPERATIONS_ADMIN' || r.name.toUpperCase() === 'OPS_ADMIN');
    const hasCashier = roles.some(r => r.name.toUpperCase() === 'CASHIER' || r.name === 'Cashier');

    if (!hasAdmin) {
      const created = await prisma.role.create({ data: { name: 'ADMIN', description: 'المدير العام للنظام (Super Admin)' } });
      roles.push({ id: created.id, name: created.name, description: created.description });
    }
    if (!hasOps) {
      const created = await prisma.role.create({ data: { name: 'OPERATIONS_ADMIN', description: 'أدمن تشغيلي (إدارة العمليات والمنتجات والطلبات والكاشير)' } });
      roles.push({ id: created.id, name: created.name, description: created.description });
    }
    if (!hasCashier) {
      const created = await prisma.role.create({ data: { name: 'CASHIER', description: 'كاشير نقطة البيع' } });
      roles.push({ id: created.id, name: created.name, description: created.description });
    }
  } catch (err) {
    console.warn('Prisma roles fetch error:', err);
    roles = [
      { id: 'role-admin', name: 'ADMIN', description: 'أدمن رئيسي' },
      { id: 'role-ops', name: 'OPERATIONS_ADMIN', description: 'أدمن تشغيلي' },
      { id: 'role-cashier', name: 'CASHIER', description: 'كاشير' }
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

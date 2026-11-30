'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { 
  Users, UserPlus, Shield, ShieldCheck, Key, Eye, EyeOff, Search, 
  CheckCircle2, XCircle, AlertCircle, Trash2, Edit3, Lock, RefreshCw, 
  Sparkles, Check, ChevronDown, UserCheck, UserX, Crown, ShoppingCart, 
  Briefcase, Activity
} from 'lucide-react';
import { 
  createEmployee, 
  updateEmployee, 
  toggleEmployeeStatus, 
  deleteEmployee 
} from '@/actions/employees';

export interface EmployeeRole {
  id: string;
  name: string;
  description?: string | null;
}

export interface EmployeeItem {
  id: string;
  name: string;
  email: string;
  roleId: string;
  role: EmployeeRole;
  isActive: boolean;
  hasPin: boolean;
  hasPassword: boolean;
  createdAt?: string;
  permissions?: any[];
}

interface Props {
  initialEmployees: EmployeeItem[];
  roles: EmployeeRole[];
  currentEmployeeId: string;
}

export default function AdminEmployeesClient({
  initialEmployees,
  roles,
  currentEmployeeId,
}: Props) {
  const [employees, setEmployees] = useState<EmployeeItem[]>(initialEmployees);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<'ALL' | 'ADMIN' | 'OPERATIONS_ADMIN' | 'CASHIER'>('ALL');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form Fields
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formPin, setFormPin] = useState('');
  const [formRoleId, setFormRoleId] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);

  // Eye Toggles
  const [showPassword, setShowPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);

  // Auto-find roles IDs
  const adminRole = roles.find(r => r.name.toUpperCase() === 'ADMIN' || r.name === 'Admin');
  const opsRole = roles.find(r => r.name.toUpperCase() === 'OPERATIONS_ADMIN' || r.name.toUpperCase() === 'OPS_ADMIN');
  const cashierRole = roles.find(r => r.name.toUpperCase() === 'CASHIER' || r.name === 'Cashier');

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingEmployee(null);
    setFormName('');
    setFormEmail('');
    setFormPassword('');
    setFormPin('1234');
    // Default to Super Admin or Ops Admin
    setFormRoleId(adminRole?.id || roles[0]?.id || '');
    setFormIsActive(true);
    setShowPassword(false);
    setShowPin(false);
    setFormError(null);
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (emp: EmployeeItem) => {
    setEditingEmployee(emp);
    setFormName(emp.name);
    setFormEmail(emp.email);
    setFormPassword('');
    setFormPin('');
    setFormRoleId(emp.roleId);
    setFormIsActive(emp.isActive);
    setShowPassword(false);
    setShowPin(false);
    setFormError(null);
    setIsModalOpen(true);
  };

  // Close Modal
  const handleCloseModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    setEditingEmployee(null);
    setFormError(null);
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const name = formName.trim();
    const email = formEmail.trim().toLowerCase();
    const password = formPassword.trim();
    const pin = formPin.trim();

    if (!name || !email || !formRoleId) {
      setFormError('يرجى ملء جميع الحقول الإلزامية');
      return;
    }

    if (!editingEmployee && !password) {
      setFormError('يرجى إدخال كلمة مرور للمسؤول الجديد');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingEmployee) {
        // Update
        const res = await updateEmployee({
          id: editingEmployee.id,
          name,
          email,
          roleId: formRoleId,
          isActive: formIsActive,
          password: password || undefined,
          pin: pin || undefined,
          adminId: currentEmployeeId,
        });

        if (res.success) {
          const selectedRoleObj = roles.find(r => r.id === formRoleId) || editingEmployee.role;
          setEmployees(prev => prev.map(item => item.id === editingEmployee.id ? {
            ...item,
            name,
            email,
            roleId: formRoleId,
            role: selectedRoleObj,
            isActive: formIsActive,
            hasPin: pin ? true : item.hasPin,
            hasPassword: password ? true : item.hasPassword,
          } : item));

          setFeedbackMessage({ type: 'success', text: `تم تحديث بيانات المسؤول (${name}) بنجاح` });
          setTimeout(() => setFeedbackMessage(null), 4000);
          handleCloseModal();
        } else {
          setFormError(res.error || 'فشل تحديث بيانات الموظف');
        }
      } else {
        // Create
        const res = await createEmployee({
          name,
          email,
          password: password || '1234',
          pin: pin || '1234',
          roleId: formRoleId,
          isActive: formIsActive,
          bootstrapAdminId: currentEmployeeId,
        });

        if (res.success && res.employeeId) {
          const selectedRoleObj = roles.find(r => r.id === formRoleId) || { id: formRoleId, name: 'ADMIN' };
          const newEmp: EmployeeItem = {
            id: res.employeeId,
            name,
            email,
            roleId: formRoleId,
            role: selectedRoleObj,
            isActive: formIsActive,
            hasPin: !!pin,
            hasPassword: true,
            createdAt: new Date().toISOString(),
          };

          setEmployees(prev => [newEmp, ...prev]);
          setFeedbackMessage({ type: 'success', text: `تم إنشاء حساب المسؤول (${name}) بنجاح` });
          setTimeout(() => setFeedbackMessage(null), 4000);
          handleCloseModal();
        } else {
          setFormError(res.error || 'فشل إضافة المسؤول');
        }
      }
    } catch (err: any) {
      setFormError(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Toggle Active/Inactive
  const handleToggleStatus = async (empId: string) => {
    const target = employees.find(e => e.id === empId);
    if (!target) return;

    if (empId === currentEmployeeId) {
      alert('لا يمكنك تعطيل حسابك الشخصي الحالي وأنت مسجل الدخول به');
      return;
    }

    try {
      const res = await toggleEmployeeStatus(empId, currentEmployeeId);
      if (res.success) {
        setEmployees(prev => prev.map(e => e.id === empId ? { ...e, isActive: !e.isActive } : e));
        setFeedbackMessage({ 
          type: 'success', 
          text: `تم ${target.isActive ? 'تعطيل' : 'تفعيل'} حساب (${target.name}) بنجاح` 
        });
        setTimeout(() => setFeedbackMessage(null), 4000);
      } else {
        alert(res.error || 'فشل تغيير حالة الحساب');
      }
    } catch (e: any) {
      alert(e.message || 'حدث خطأ أثناء تعديل الحالة');
    }
  };

  // Delete Employee
  const handleDelete = async (empId: string) => {
    const target = employees.find(e => e.id === empId);
    if (!target) return;

    if (empId === currentEmployeeId) {
      alert('لا يمكنك حذف حسابك الشخصي الذي تستخدمه حالياً');
      return;
    }

    if (!confirm(`هل أنت متأكد تماماً من حذف حساب (${target.name}) نهائياً من قاعدة البيانات؟ لن يمكن استرجاعه.`)) {
      return;
    }

    try {
      const res = await deleteEmployee(empId, currentEmployeeId);
      if (res.success) {
        setEmployees(prev => prev.filter(e => e.id !== empId));
        setFeedbackMessage({ type: 'success', text: `تم حذف حساب (${target.name}) نهائياً` });
        setTimeout(() => setFeedbackMessage(null), 4000);
      } else {
        alert(res.error || 'فشل حذف الحساب');
      }
    } catch (e: any) {
      alert(e.message || 'حدث خطأ أثناء الحذف');
    }
  };

  // Filtered employees list
  const filteredEmployees = useMemo(() => {
    return employees.filter(emp => {
      // Role Filter
      if (selectedRoleFilter === 'ADMIN') {
        const isAdm = emp.role?.name?.toUpperCase() === 'ADMIN' || emp.role?.name === 'Admin';
        if (!isAdm) return false;
      } else if (selectedRoleFilter === 'OPERATIONS_ADMIN') {
        const isOps = emp.role?.name?.toUpperCase() === 'OPERATIONS_ADMIN' || emp.role?.name?.toUpperCase() === 'OPS_ADMIN';
        if (!isOps) return false;
      } else if (selectedRoleFilter === 'CASHIER') {
        const isCash = emp.role?.name?.toUpperCase() === 'CASHIER' || emp.role?.name === 'Cashier';
        if (!isCash) return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchName = emp.name.toLowerCase().includes(q);
        const matchEmail = emp.email.toLowerCase().includes(q);
        return matchName || matchEmail;
      }

      return true;
    });
  }, [employees, selectedRoleFilter, searchQuery]);

  // Statistics
  const stats = useMemo(() => {
    const total = employees.length;
    const superAdmins = employees.filter(e => e.role?.name?.toUpperCase() === 'ADMIN' || e.role?.name === 'Admin').length;
    const opsAdmins = employees.filter(e => e.role?.name?.toUpperCase() === 'OPERATIONS_ADMIN' || e.role?.name?.toUpperCase() === 'OPS_ADMIN').length;
    const cashiers = employees.filter(e => e.role?.name?.toUpperCase() === 'CASHIER' || e.role?.name === 'Cashier').length;
    const active = employees.filter(e => e.isActive).length;
    return { total, superAdmins, opsAdmins, cashiers, active };
  }, [employees]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto font-sans" dir="rtl">
      
      {/* Page Title & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2.5 rounded-2xl bg-pink-100 text-[#E6007E] border border-pink-200 shadow-xs">
              <Users className="w-6 h-6" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-zinc-900 font-heading">
              إدارة المسؤولين والموظفين (Staff & Admins)
            </h1>
          </div>
          <p className="text-xs text-zinc-500">
            التحكم الشامل بحسابات الأدمن الرئيسي، الأدمن التشغيلي، وكاشيرات الفروع والصلاحيات
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-[#E6007E] to-[#C4006B] hover:from-[#c4006b] hover:to-[#a10057] text-white font-extrabold text-xs sm:text-sm shadow-md shadow-pink-500/20 transition-all cursor-pointer active:scale-95 shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>إضافة مسؤول جديد</span>
        </button>
      </div>

      {/* Feedback Toast */}
      {feedbackMessage && (
        <div className={`p-4 rounded-2xl text-xs font-bold flex items-center gap-2 shadow-sm border animate-fade-in ${
          feedbackMessage.type === 'success' 
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
            : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {feedbackMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedbackMessage.text}</span>
        </div>
      )}

      {/* Quick Statistics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3.5 bg-white rounded-2xl border border-zinc-200 shadow-2xs">
          <span className="text-[11px] font-bold text-zinc-500 block">إجمالي الحسابات</span>
          <p className="text-xl font-black text-zinc-900 font-mono mt-0.5">{stats.total}</p>
        </div>
        <div className="p-3.5 bg-gradient-to-br from-purple-50 to-pink-50/50 rounded-2xl border border-purple-200 shadow-2xs">
          <span className="text-[11px] font-bold text-purple-700 block">أدمن رئيسي 👑</span>
          <p className="text-xl font-black text-purple-900 font-mono mt-0.5">{stats.superAdmins}</p>
        </div>
        <div className="p-3.5 bg-gradient-to-br from-pink-50 to-rose-50/50 rounded-2xl border border-pink-200 shadow-2xs">
          <span className="text-[11px] font-bold text-[#E6007E] block">أدمن تشغيلي ⚡</span>
          <p className="text-xl font-black text-[#E6007E] font-mono mt-0.5">{stats.opsAdmins}</p>
        </div>
        <div className="p-3.5 bg-zinc-50 rounded-2xl border border-zinc-200 shadow-2xs">
          <span className="text-[11px] font-bold text-zinc-600 block">كاشير 🛒</span>
          <p className="text-xl font-black text-zinc-800 font-mono mt-0.5">{stats.cashiers}</p>
        </div>
        <div className="p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-200 shadow-2xs col-span-2 sm:col-span-1">
          <span className="text-[11px] font-bold text-emerald-700 block">نشط حالياً 🟢</span>
          <p className="text-xl font-black text-emerald-900 font-mono mt-0.5">{stats.active}</p>
        </div>
      </div>

      {/* Search & Role Filter Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-zinc-200 shadow-2xs">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-zinc-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم أو البريد الإلكتروني..."
            className="w-full ps-9 pe-4 py-2 bg-zinc-50 border border-zinc-200 focus:border-[#E6007E] rounded-xl text-xs font-bold text-zinc-800 outline-none transition"
          />
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setSelectedRoleFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer shrink-0 ${
              selectedRoleFilter === 'ALL'
                ? 'bg-zinc-900 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
            }`}
          >
            الكل ({employees.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedRoleFilter('ADMIN')}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer shrink-0 ${
              selectedRoleFilter === 'ADMIN'
                ? 'bg-purple-900 text-white shadow-xs'
                : 'bg-purple-50 text-purple-700 hover:bg-purple-100'
            }`}
          >
            أدمن رئيسي ({stats.superAdmins})
          </button>
          <button
            type="button"
            onClick={() => setSelectedRoleFilter('OPERATIONS_ADMIN')}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer shrink-0 ${
              selectedRoleFilter === 'OPERATIONS_ADMIN'
                ? 'bg-[#E6007E] text-white shadow-xs'
                : 'bg-pink-50 text-[#E6007E] hover:bg-pink-100'
            }`}
          >
            أدمن تشغيلي ({stats.opsAdmins})
          </button>
          <button
            type="button"
            onClick={() => setSelectedRoleFilter('CASHIER')}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition cursor-pointer shrink-0 ${
              selectedRoleFilter === 'CASHIER'
                ? 'bg-zinc-800 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            كاشير ({stats.cashiers})
          </button>
        </div>
      </div>

      {/* Employees Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredEmployees.map((emp) => {
          const isSuperAdmin = emp.role?.name?.toUpperCase() === 'ADMIN' || emp.role?.name === 'Admin';
          const isOpsAdmin = emp.role?.name?.toUpperCase() === 'OPERATIONS_ADMIN' || emp.role?.name?.toUpperCase() === 'OPS_ADMIN';
          const isCashier = emp.role?.name?.toUpperCase() === 'CASHIER' || emp.role?.name === 'Cashier';
          const isCurrentUser = emp.id === currentEmployeeId;

          return (
            <div
              key={emp.id}
              className={`bg-white rounded-3xl p-5 border transition-all duration-200 shadow-2xs hover:shadow-md flex flex-col justify-between space-y-4 ${
                isCurrentUser ? 'border-[#E6007E]/50 ring-2 ring-pink-500/10' : 'border-zinc-200'
              }`}
            >
              <div className="space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-black text-sm shrink-0 border ${
                      isSuperAdmin ? 'bg-purple-50 text-purple-700 border-purple-200' :
                      isOpsAdmin ? 'bg-pink-50 text-[#E6007E] border-pink-200' :
                      'bg-zinc-100 text-zinc-700 border-zinc-200'
                    }`}>
                      {isSuperAdmin ? <Crown className="w-5 h-5 text-purple-600" /> :
                       isOpsAdmin ? <Briefcase className="w-5 h-5 text-[#E6007E]" /> :
                       <ShoppingCart className="w-5 h-5 text-zinc-600" />}
                    </div>

                    <div className="truncate">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-extrabold text-zinc-900 text-sm truncate">{emp.name}</h3>
                        {isCurrentUser && (
                          <span className="px-1.5 py-0.5 rounded-md bg-pink-100 text-[#E6007E] text-[10px] font-black shrink-0">
                            حسابك
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 font-mono truncate" dir="ltr">{emp.email}</p>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black shrink-0 border ${
                    emp.isActive 
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${emp.isActive ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                    <span>{emp.isActive ? 'نشط' : 'معطل'}</span>
                  </span>
                </div>

                {/* Role & Badges */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className={`px-2.5 py-1 rounded-xl text-xs font-bold border ${
                    isSuperAdmin ? 'bg-purple-50 text-purple-800 border-purple-200' :
                    isOpsAdmin ? 'bg-pink-50 text-[#E6007E] border-pink-200' :
                    'bg-zinc-100 text-zinc-800 border-zinc-200'
                  }`}>
                    {isSuperAdmin ? '👑 أدمن رئيسي (Super Admin)' :
                     isOpsAdmin ? '⚡ أدمن تشغيلي (Operations)' :
                     '🛒 كاشير نقطة البيع'}
                  </span>

                  <span className="px-2 py-0.5 rounded-lg bg-zinc-50 border border-zinc-200 text-zinc-500 text-[11px] font-mono">
                    PIN: {emp.hasPin ? 'مشفّر 🔒' : 'غير معيّن'}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(emp)}
                    className="p-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition cursor-pointer flex items-center gap-1 text-xs font-bold"
                    title="تعديل بيانات الحساب وكلمة المرور"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>تعديل</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleStatus(emp.id)}
                    disabled={isCurrentUser}
                    className={`p-2 rounded-xl transition cursor-pointer flex items-center gap-1 text-xs font-bold disabled:opacity-30 disabled:cursor-not-allowed ${
                      emp.isActive
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                    }`}
                    title={emp.isActive ? 'تعطيل الحساب مؤقتاً' : 'تفعيل الحساب'}
                  >
                    {emp.isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                    <span>{emp.isActive ? 'تعطيل' : 'تفعيل'}</span>
                  </button>
                </div>

                {!isCurrentUser && (
                  <button
                    type="button"
                    onClick={() => handleDelete(emp.id)}
                    className="p-2 rounded-xl text-rose-500 hover:text-white hover:bg-rose-600 transition cursor-pointer"
                    title="حذف الحساب نهائياً"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {filteredEmployees.length === 0 && (
          <div className="col-span-full bg-white p-12 text-center rounded-3xl border border-zinc-200 text-zinc-500 space-y-2">
            <Users className="w-10 h-10 mx-auto text-zinc-300" />
            <p className="font-bold text-sm text-zinc-700">لا يوجد موظفون أو مسؤولون يطابقون هذا البحث</p>
            <p className="text-xs text-zinc-400">يمكنك تغيير فلتر الدور أو إضافة مسؤول جديد بالزر أعلاه.</p>
          </div>
        )}
      </div>

      {/* ==============================================================
          CREATE / EDIT EMPLOYEE MODAL (مع زر العين واختيار الأدمن)
      ============================================================== */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto" dir="rtl">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-zinc-200 space-y-6 my-auto animate-fade-in relative">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-2xl bg-pink-100 text-[#E6007E]">
                  {editingEmployee ? <Edit3 className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
                </div>
                <div>
                  <h2 className="text-lg font-black text-zinc-900 font-heading">
                    {editingEmployee ? 'تعديل بيانات المسؤول / الموظف' : 'إضافة مسؤول جديد للنظام'}
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    {editingEmployee ? `تعديل الحساب: ${editingEmployee.name}` : 'تعيين الرتبة وكلمة المرور وحالة الحساب'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                disabled={isSubmitting}
                className="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-500 flex items-center justify-center text-sm font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Form Error */}
            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            {/* Modal Form */}
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              
              {/* Name & Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-zinc-700 mb-1">الاسم الكامل: *</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="مثل: سمير دياب"
                    className="w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl font-bold text-zinc-800 outline-none focus:border-[#E6007E]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-zinc-700 mb-1">البريد الإلكتروني: *</label>
                  <input
                    type="email"
                    required
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="admin@ghazal.jo"
                    className="w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl font-mono text-xs text-zinc-800 outline-none focus:border-[#E6007E]"
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Password with Eye Toggle */}
              <div>
                <label className="block font-bold text-zinc-700 mb-1">
                  {editingEmployee ? 'تحديث كلمة المرور (اتركه فارغاً لعدم التغيير):' : 'كلمة المرور الخاصة بالحساب: *'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required={!editingEmployee}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder={editingEmployee ? 'اتركه فارغاً للحفاظ على كلمة المرور السابقة' : 'أدخل كلمة مرور قوية'}
                    className="w-full ps-3.5 pe-10 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl font-bold text-zinc-800 outline-none focus:border-[#E6007E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-1 cursor-pointer"
                    title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4 text-[#E6007E]" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[10px] text-zinc-400 mt-1">
                  💡 زر العين يتيح لك رؤية كلمة المرور والتأكد من صحتها قبل الحفظ.
                </p>
              </div>

              {/* PIN Code with Eye Toggle */}
              <div>
                <label className="block font-bold text-zinc-700 mb-1">
                  رمز PIN السريع للكاشير (4 أرقام):
                </label>
                <div className="relative">
                  <input
                    type={showPin ? 'text' : 'password'}
                    maxLength={8}
                    value={formPin}
                    onChange={(e) => setFormPin(e.target.value)}
                    placeholder="1234"
                    className="w-full ps-3.5 pe-10 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl font-mono tracking-widest text-zinc-800 outline-none focus:border-[#E6007E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin(!showPin)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-1 cursor-pointer"
                    title={showPin ? 'إخفاء رمز PIN' : 'إظهار رمز PIN'}
                  >
                    {showPin ? <EyeOff className="w-4 h-4 text-[#E6007E]" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[10px] text-zinc-400 mt-1">
                  يستخدم لتبديل الموظف وتسجيل الدخول السريع في شاشة الكاشير.
                </p>
              </div>

              {/* ROLE SELECTION (أدمن رئيسي أو أدمن تشغيلي أو كاشير) */}
              <div>
                <label className="block font-bold text-zinc-700 mb-2">
                  نوع ورتبة المسؤول (Role): *
                </label>
                <div className="grid grid-cols-1 gap-2.5">
                  
                  {/* Option 1: Super Admin */}
                  {adminRole && (
                    <label
                      onClick={() => setFormRoleId(adminRole.id)}
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 transition cursor-pointer ${
                        formRoleId === adminRole.id
                          ? 'bg-purple-50/70 border-purple-600 ring-2 ring-purple-500/10'
                          : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100/70'
                      }`}
                    >
                      <input
                        type="radio"
                        name="roleSelect"
                        checked={formRoleId === adminRole.id}
                        onChange={() => setFormRoleId(adminRole.id)}
                        className="mt-1 text-purple-600"
                      />
                      <div className="flex-1">
                        <div className="flex items-center gap-1.5">
                          <Crown className="w-4 h-4 text-purple-600" />
                          <span className="font-extrabold text-sm text-purple-950">أدمن رئيسي (Super Admin)</span>
                          <span className="px-2 py-0.5 rounded-full bg-purple-200 text-purple-800 text-[10px] font-black">
                            صلاحيات كاملة
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                          صلاحية مطلقة للنظام: إدارة الموظفين، الإعدادات الحساسة، النسخ الاحتياطية، المالية، والكتالوج والكاشير.
                        </p>
                      </div>
                    </label>
                  )}

                  {/* Option 2: Operations Admin */}
                  {opsRole && (
                    <label
                      onClick={() => setFormRoleId(opsRole.id)}
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 transition cursor-pointer ${
                        formRoleId === opsRole.id
                          ? 'bg-pink-50/70 border-[#E6007E] ring-2 ring-pink-500/10'
                          : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100/70'
                      }`}
                    >
                      <input
                        type="radio"
                        name="roleSelect"
                        checked={formRoleId === opsRole.id}
                        onChange={() => setFormRoleId(opsRole.id)}
                        className="mt-1 text-[#E6007E]"
                      />
                      <div className="flex-1">
                        <div className="flex items-center gap-1.5">
                          <Briefcase className="w-4 h-4 text-[#E6007E]" />
                          <span className="font-extrabold text-sm text-[#E6007E]">أدمن تشغيلي فقط (Operations Admin)</span>
                          <span className="px-2 py-0.5 rounded-full bg-pink-100 text-pink-700 text-[10px] font-black">
                            عمليات وتشغيل
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                          إدارة العمليات اليومية: المنتجات، الأقسام، الطلبات، الشحنات والتوصيل، العروض، الزبائن، ومبيعات الكاشير (بدون إدارة الموظفين أو النظام).
                        </p>
                      </div>
                    </label>
                  )}

                  {/* Option 3: Cashier */}
                  {cashierRole && (
                    <label
                      onClick={() => setFormRoleId(cashierRole.id)}
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 transition cursor-pointer ${
                        formRoleId === cashierRole.id
                          ? 'bg-zinc-100 border-zinc-900 ring-2 ring-zinc-900/10'
                          : 'bg-zinc-50 border-zinc-200 hover:bg-zinc-100/70'
                      }`}
                    >
                      <input
                        type="radio"
                        name="roleSelect"
                        checked={formRoleId === cashierRole.id}
                        onChange={() => setFormRoleId(cashierRole.id)}
                        className="mt-1 text-zinc-900"
                      />
                      <div className="flex-1">
                        <div className="flex items-center gap-1.5">
                          <ShoppingCart className="w-4 h-4 text-zinc-700" />
                          <span className="font-extrabold text-sm text-zinc-900">كاشير نقطة البيع (Cashier)</span>
                          <span className="px-2 py-0.5 rounded-full bg-zinc-200 text-zinc-700 text-[10px] font-black">
                            كاشير فقط
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                          مخصص للبيع والقبض والإرجاع السريع في فرع عين الباشا عبر شاشة الكاشير المستقلة.
                        </p>
                      </div>
                    </label>
                  )}

                </div>
              </div>

              {/* Account Status */}
              <div>
                <label className="block font-bold text-zinc-700 mb-1">حالة الحساب:</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormIsActive(true)}
                    className={`py-2 rounded-xl font-bold border transition ${
                      formIsActive
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                    }`}
                  >
                    حساب نشط ومفعّل 🟢
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormIsActive(false)}
                    className={`py-2 rounded-xl font-bold border transition ${
                      !formIsActive
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                    }`}
                  >
                    حساب معطل مؤقتاً 🔴
                  </button>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#E6007E] to-[#C4006B] hover:from-[#c4006b] hover:to-[#a10057] disabled:opacity-50 text-white font-extrabold shadow-md shadow-pink-500/20 transition cursor-pointer flex items-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>جاري الحفظ...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{editingEmployee ? 'حفظ التعديلات' : 'إضافة المسؤول الآن'}</span>
                    </>
                  )}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}

'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Receipt,
  Users,
  CreditCard,
  Building2,
  ArrowUpRight,
  ArrowDownLeft,
  PlusCircle,
  Search,
  Calendar,
  AlertTriangle,
  Clock,
  Printer,
  FileText,
  DollarSign,
  Wallet,
  Landmark,
  User,
  CheckCircle2,
  X,
  Loader2,
  RefreshCw,
  TrendingDown,
  Layers
} from 'lucide-react';
import {
  getFinancialHubData,
  createFinancialPartyAction,
  recordSupplierPurchaseAction,
  recordFinancialPaymentAction,
  recordStoreDebtAction,
  recordStoreReceivableAction,
  collectStoreReceivableAction,
  FinancialHubData,
  FinancialPartySummary,
  FinancialObligationRecord,
  FinancialPaymentRecord
} from '@/actions/finance-obligations';
import { filsToDisplay, jodToFils } from '@/lib/money';
import AccountStatementModal from './AccountStatementModal';

interface Props {
  initialExpenses?: any[];
  onExpenseAdded?: () => void;
}

type SubTab = 'expenses' | 'suppliers' | 'store_debts' | 'receivables' | 'payments_log';

export default function FinancialSettlementsHub({ initialExpenses = [] }: Props) {
  const [data, setData] = useState<FinancialHubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('suppliers');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Statement Modal State
  const [statementPartyId, setStatementPartyId] = useState<string | null>(null);

  // Action Modals State
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isAddPartyModalOpen, setIsAddPartyModalOpen] = useState(false);
  const [isAddDebtModalOpen, setIsAddDebtModalOpen] = useState(false);
  const [isAddReceivableModalOpen, setIsAddReceivableModalOpen] = useState(false);
  const [isCollectReceivableModalOpen, setIsCollectReceivableModalOpen] = useState(false);

  // Pre-selected party for quick payment
  const [selectedPartyForPayment, setSelectedPartyForPayment] = useState<FinancialPartySummary | null>(null);
  const [selectedReceivableForCollection, setSelectedReceivableForCollection] = useState<FinancialObligationRecord | null>(null);

  // Forms submitting state
  const [isSubmitting, setIsSubmitting] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getFinancialHubData();
      setData(res);
    } catch (err: any) {
      console.error('Failed to load financial hub data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filtered lists
  const filteredSuppliers = useMemo(() => {
    if (!data?.parties) return [];
    const list = data.parties.filter(p => p.type === 'SUPPLIER');
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(p =>
      p.name.toLowerCase().includes(q) ||
      (p.companyName && p.companyName.toLowerCase().includes(q)) ||
      (p.category && p.category.toLowerCase().includes(q)) ||
      (p.phone && p.phone.includes(q))
    );
  }, [data?.parties, searchQuery]);

  const filteredStoreDebts = useMemo(() => {
    if (!data?.obligations) return [];
    const list = data.obligations.filter(o => o.type === 'STORE_DEBT');
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(o =>
      o.description.toLowerCase().includes(q) ||
      o.partyName.toLowerCase().includes(q) ||
      o.obligationNumber.toLowerCase().includes(q)
    );
  }, [data?.obligations, searchQuery]);

  const filteredReceivables = useMemo(() => {
    if (!data?.obligations) return [];
    const list = data.obligations.filter(o => o.type === 'STORE_RECEIVABLE');
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase();
    return list.filter(o =>
      o.description.toLowerCase().includes(q) ||
      o.partyName.toLowerCase().includes(q) ||
      o.obligationNumber.toLowerCase().includes(q)
    );
  }, [data?.obligations, searchQuery]);

  const filteredPayments = useMemo(() => {
    if (!data?.payments) return [];
    if (!searchQuery.trim()) return data.payments;
    const q = searchQuery.toLowerCase();
    return data.payments.filter(p =>
      p.partyName.toLowerCase().includes(q) ||
      p.paymentNumber.toLowerCase().includes(q) ||
      (p.notes && p.notes.toLowerCase().includes(q))
    );
  }, [data?.payments, searchQuery]);

  // -------------------------------------------------------------
  // FORM STATES: 1. Credit Purchase from Supplier
  // -------------------------------------------------------------
  const [purchasePartyId, setPurchasePartyId] = useState('');
  const [purchaseTotalJod, setPurchaseTotalJod] = useState('');
  const [purchasePaidJod, setPurchasePaidJod] = useState('');
  const [purchaseSource, setPurchaseSource] = useState<'CASHIER_DRAWER' | 'BANK_TRANSFER' | 'OWNER_PERSONAL'>('CASHIER_DRAWER');
  const [purchaseInvoiceRef, setPurchaseInvoiceRef] = useState('');
  const [purchaseDescription, setPurchaseDescription] = useState('شراء بضاعة على الذمة');
  const [purchaseDueDate, setPurchaseDueDate] = useState('');
  const [purchaseNotes, setPurchaseNotes] = useState('');

  const purchaseRemainingJod = useMemo(() => {
    const total = parseFloat(purchaseTotalJod) || 0;
    const paid = parseFloat(purchasePaidJod) || 0;
    return Math.max(0, total - paid).toFixed(3);
  }, [purchaseTotalJod, purchasePaidJod]);

  const handlePurchaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchasePartyId) return alert('يرجى اختيار المورد أو المندوب');
    const totalFils = jodToFils(purchaseTotalJod);
    const paidFils = jodToFils(purchasePaidJod || '0');

    if (totalFils <= 0) return alert('قيمة الفاتورة يجب أن تكون أكبر من صفر');
    if (paidFils > totalFils) return alert('المبلغ المدفوع فوراً لا يمكن أن يتجاوز إجمالي الفاتورة');

    setIsSubmitting(true);
    try {
      const res = await recordSupplierPurchaseAction({
        partyId: purchasePartyId,
        totalAmountFils: totalFils,
        immediatePaidFils: paidFils,
        paymentSource: purchaseSource,
        invoiceRef: purchaseInvoiceRef,
        description: purchaseDescription,
        dueDate: purchaseDueDate || undefined,
        notes: purchaseNotes
      });

      if (!res.success) {
        alert(res.error || 'فشل تسجيل الفاتورة');
        return;
      }

      const addedDebtFils = 'remainingFils' in res ? (res.remainingFils ?? 0) : 0;
      showToast(`تم تسجيل فاتورة الشراء بنجاح! الرصيد المضاف على الذمة: ${filsToDisplay(addedDebtFils)} د.أ`);
      setIsPurchaseModalOpen(false);
      setPurchaseTotalJod('');
      setPurchasePaidJod('');
      setPurchaseInvoiceRef('');
      setPurchaseDueDate('');
      setPurchaseNotes('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // FORM STATES: 2. Settle Debt / Pay Supplier
  // -------------------------------------------------------------
  const [paymentPartyId, setPaymentPartyId] = useState('');
  const [paymentAmountJod, setPaymentAmountJod] = useState('');
  const [paymentSource, setPaymentSource] = useState<'CASHIER_DRAWER' | 'BANK_TRANSFER' | 'OWNER_PERSONAL'>('CASHIER_DRAWER');
  const [paymentReceiptRef, setPaymentReceiptRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  const currentPartyOutstandingFils = useMemo(() => {
    const p = data?.parties.find(x => x.id === paymentPartyId);
    return p ? p.remainingDebtFils : 0;
  }, [data?.parties, paymentPartyId]);

  const paymentRemainingBalanceJod = useMemo(() => {
    const out = currentPartyOutstandingFils / 1000;
    const pay = parseFloat(paymentAmountJod) || 0;
    return Math.max(0, out - pay).toFixed(3);
  }, [currentPartyOutstandingFils, paymentAmountJod]);

  const openPaymentForParty = (p: FinancialPartySummary) => {
    setSelectedPartyForPayment(p);
    setPaymentPartyId(p.id);
    setPaymentAmountJod((p.remainingDebtFils / 1000).toFixed(3));
    setIsPaymentModalOpen(true);
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentPartyId) return alert('يرجى اختيار المورد أو الجهة');
    const amountFils = jodToFils(paymentAmountJod);
    if (amountFils <= 0) return alert('مبلغ التسديد يجب أن يكون أكبر من صفر');

    setIsSubmitting(true);
    try {
      const res = await recordFinancialPaymentAction({
        partyId: paymentPartyId,
        amountFils,
        paymentSource,
        receiptRef: paymentReceiptRef,
        notes: paymentNotes
      });

      if (!res.success) {
        alert(res.error || 'فشل تسجيل عملية التسديد');
        return;
      }

      showToast(`تم اعتماد التسديد بنجاح بمبلغ ${paymentAmountJod} د.أ`);
      setIsPaymentModalOpen(false);
      setPaymentAmountJod('');
      setPaymentReceiptRef('');
      setPaymentNotes('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // FORM STATES: 3. Add Party (Supplier/Creditor)
  // -------------------------------------------------------------
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyCompany, setNewPartyCompany] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyType, setNewPartyType] = useState<'SUPPLIER' | 'CREDITOR' | 'DEBTOR'>('SUPPLIER');
  const [newPartyCategory, setNewPartyCategory] = useState('مكياج وعناية');
  const [newPartyOpeningJod, setNewPartyOpeningJod] = useState('');
  const [newPartyNotes, setNewPartyNotes] = useState('');

  const handleAddPartySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPartyName.trim()) return alert('اسم المندوب أو الجهة مطلوب');

    setIsSubmitting(true);
    try {
      const res = await createFinancialPartyAction({
        name: newPartyName,
        companyName: newPartyCompany,
        phone: newPartyPhone,
        type: newPartyType,
        category: newPartyCategory,
        openingDebtFils: jodToFils(newPartyOpeningJod || '0'),
        notes: newPartyNotes
      });

      if (!res.success) {
        alert(res.error || 'فشل إضافة الجهة');
        return;
      }

      showToast(`تمت إضافة (${newPartyName}) بنجاح!`);
      setIsAddPartyModalOpen(false);
      setNewPartyName('');
      setNewPartyCompany('');
      setNewPartyPhone('');
      setNewPartyOpeningJod('');
      setNewPartyNotes('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // FORM STATES: 4. Add Store Debt
  // -------------------------------------------------------------
  const [debtCreditorName, setDebtCreditorName] = useState('');
  const [debtCategory, setDebtCategory] = useState<string>('إيجارات مستحقة');
  const [debtAmountJod, setDebtAmountJod] = useState('');
  const [debtDescription, setDebtDescription] = useState('');
  const [debtDueDate, setDebtDueDate] = useState('');
  const [debtNotes, setDebtNotes] = useState('');

  const handleAddDebtSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!debtCreditorName.trim()) return alert('اسم الجهة أو المستفيد مطلوب');
    const amountFils = jodToFils(debtAmountJod);
    if (amountFils <= 0) return alert('مبلغ الدين يجب أن يكون أكبر من صفر');

    setIsSubmitting(true);
    try {
      const res = await recordStoreDebtAction({
        partyName: debtCreditorName,
        category: debtCategory,
        amountFils,
        description: debtDescription || debtCategory,
        dueDate: debtDueDate || undefined,
        notes: debtNotes
      });

      if (!res.success) {
        alert(res.error || 'فشل تسجيل الدين');
        return;
      }

      showToast(`تم تسجيل التزام مالي جديد بمبلغ ${debtAmountJod} د.أ`);
      setIsAddDebtModalOpen(false);
      setDebtCreditorName('');
      setDebtAmountJod('');
      setDebtDescription('');
      setDebtDueDate('');
      setDebtNotes('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // FORM STATES: 5. Store Receivable (ذمة للمحل)
  // -------------------------------------------------------------
  const [recDebtorName, setRecDebtorName] = useState('');
  const [recPhone, setRecPhone] = useState('');
  const [recAmountJod, setRecAmountJod] = useState('');
  const [recDescription, setRecDescription] = useState('سلفة شخصية مؤقتة');
  const [recTakenFromDrawer, setRecTakenFromDrawer] = useState(true);
  const [recDueDate, setRecDueDate] = useState('');
  const [recNotes, setRecNotes] = useState('');

  const handleAddReceivableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recDebtorName.trim()) return alert('اسم الشخص أو المدين مطلوب');
    const amountFils = jodToFils(recAmountJod);
    if (amountFils <= 0) return alert('المبلغ المستحق يجب أن يكون أكبر من صفر');

    setIsSubmitting(true);
    try {
      const res = await recordStoreReceivableAction({
        debtorName: recDebtorName,
        phone: recPhone,
        amountFils,
        description: recDescription,
        takenFromDrawer: recTakenFromDrawer,
        dueDate: recDueDate || undefined,
        notes: recNotes
      });

      if (!res.success) {
        alert(res.error || 'فشل تسجيل الذمة للمحل');
        return;
      }

      showToast(`تم تسجيل ذمة لصالح المحل بمبلغ ${recAmountJod} د.أ`);
      setIsAddReceivableModalOpen(false);
      setRecDebtorName('');
      setRecPhone('');
      setRecAmountJod('');
      setRecNotes('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Collect receivable form
  const [collectAmountJod, setCollectAmountJod] = useState('');
  const [collectDepositedInDrawer, setCollectDepositedInDrawer] = useState(true);
  const [collectNotes, setCollectNotes] = useState('');

  const openCollectModal = (rec: FinancialObligationRecord) => {
    setSelectedReceivableForCollection(rec);
    setCollectAmountJod((rec.remainingFils / 1000).toFixed(3));
    setIsCollectReceivableModalOpen(true);
  };

  const handleCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReceivableForCollection) return;
    const amountFils = jodToFils(collectAmountJod);
    if (amountFils <= 0) return alert('مبلغ التحصيل يجب أن يكون أكبر من صفر');

    setIsSubmitting(true);
    try {
      const res = await collectStoreReceivableAction({
        obligationId: selectedReceivableForCollection.id,
        amountFils,
        depositedInDrawer: collectDepositedInDrawer,
        notes: collectNotes
      });

      if (!res.success) {
        alert(res.error || 'فشل تسجيل التحصيل');
        return;
      }

      showToast(`تم تحصيل ${collectAmountJod} د.أ بنجاح وإيداعها في الحساب`);
      setIsCollectReceivableModalOpen(false);
      setCollectAmountJod('');
      setCollectNotes('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-5 py-2.5 rounded-xl shadow-2xl text-xs font-bold flex items-center gap-2 border border-slate-700 animate-bounce">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* TOP METRICS KPI CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Supplier Debts */}
        <div className="bg-white p-4 rounded-2xl border border-rose-100 shadow-2xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">إجمالي ذمم الموردين</span>
            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-black font-mono text-rose-600">
              {loading ? '...' : filsToDisplay(data?.summary.totalSupplierDebtsFils || 0)}
            </span>
            <span className="text-xs font-bold text-slate-400">د.أ</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>فواتير آجلة من المندوبين</span>
            {data?.summary.overdueDebtsFils ? (
              <span className="text-rose-600 font-bold flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                متأخر: {filsToDisplay(data.summary.overdueDebtsFils)}
              </span>
            ) : (
              <span className="text-emerald-600 font-bold">كل المواعيد سليمة</span>
            )}
          </div>
        </div>

        {/* Card 2: Store Other Debts */}
        <div className="bg-white p-4 rounded-2xl border border-amber-100 shadow-2xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">ديون أخرى على المحل</span>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-black font-mono text-amber-600">
              {loading ? '...' : filsToDisplay(data?.summary.totalOtherDebtsFils || 0)}
            </span>
            <span className="text-xs font-bold text-slate-400">د.أ</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
            <span>إيجارات وقروض وتجهيزات</span>
            <span className="text-slate-400 font-mono text-[10px]">التزامات مؤجلة</span>
          </div>
        </div>

        {/* Card 3: Receivables */}
        <div className="bg-white p-4 rounded-2xl border border-blue-100 shadow-2xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">مبالغ مستحقة للمحل</span>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-black font-mono text-blue-600">
              {loading ? '...' : filsToDisplay(data?.summary.totalReceivablesFils || 0)}
            </span>
            <span className="text-xs font-bold text-slate-400">د.أ</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
            <span>سلف وأموال مستردة للغير</span>
            <span className="text-blue-600 font-bold">أصول مستحقة</span>
          </div>
        </div>

        {/* Card 4: Monthly Settlements */}
        <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-2xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">التسديدات خلال الشهر</span>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-black font-mono text-emerald-600">
              {loading ? '...' : filsToDisplay(data?.summary.monthlyPaymentsFils || 0)}
            </span>
            <span className="text-xs font-bold text-slate-400">د.أ</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
            <span>صافي الالتزامات:</span>
            <span className="font-mono font-bold text-slate-800">
              {filsToDisplay(data?.summary.netObligationsFils || 0)} د.أ
            </span>
          </div>
        </div>
      </div>

      {/* ACTION TOOLBAR & QUICK BUTTONS */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPurchaseModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer active:scale-95"
          >
            <PlusCircle className="w-4 h-4 text-pink-400" />
            <span>تسجيل شراء على الذمة</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedPartyForPayment(null);
              setPaymentPartyId('');
              setPaymentAmountJod('');
              setIsPaymentModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer active:scale-95"
          >
            <CreditCard className="w-4 h-4" />
            <span>تسديد ذمة</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddPartyModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Users className="w-4 h-4 text-slate-500" />
            <span>إضافة مندوب / مورد</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddDebtModalOpen(true)}
            className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5 text-amber-600" />
            <span>تسجيل دين على المحل</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddReceivableModalOpen(true)}
            className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600" />
            <span>ذمة لصالح المحل</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="p-2 text-slate-500 hover:text-slate-800 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 transition"
            title="تحديث البيانات"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 5 SUB-TABS NAVIGATION */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="border-b border-slate-200 bg-slate-50/50 px-4 pt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto pb-px">
            <button
              type="button"
              onClick={() => setActiveSubTab('suppliers')}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-black flex items-center gap-2 transition border-b-2 cursor-pointer ${
                activeSubTab === 'suppliers'
                  ? 'bg-white border-[#E6007E] text-[#E6007E] shadow-2xs'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>ذمم الموردين والمندوبين</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 font-mono text-slate-600">
                {filteredSuppliers.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('store_debts')}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-black flex items-center gap-2 transition border-b-2 cursor-pointer ${
                activeSubTab === 'store_debts'
                  ? 'bg-white border-[#E6007E] text-[#E6007E] shadow-2xs'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>ديون المحل والالتزامات</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 font-mono text-slate-600">
                {filteredStoreDebts.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('receivables')}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-black flex items-center gap-2 transition border-b-2 cursor-pointer ${
                activeSubTab === 'receivables'
                  ? 'bg-white border-[#E6007E] text-[#E6007E] shadow-2xs'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>ذمم لصالح المحل</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 font-mono text-slate-600">
                {filteredReceivables.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubTab('payments_log')}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-black flex items-center gap-2 transition border-b-2 cursor-pointer ${
                activeSubTab === 'payments_log'
                  ? 'bg-white border-[#E6007E] text-[#E6007E] shadow-2xs'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>سجل التسديدات والتحصيلات</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 font-mono text-slate-600">
                {data?.payments.length || 0}
              </span>
            </button>
          </div>

          {/* Search Field */}
          <div className="pb-2.5 relative min-w-[200px] sm:min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="بحث بالاسم أو الرقم أو البيان..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pr-8 pl-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
            />
          </div>
        </div>

        {/* SUB-TAB 1: SUPPLIERS & DELEGATES */}
        {activeSubTab === 'suppliers' && (
          <div className="p-4 sm:p-5 space-y-4">
            {loading ? (
              <div className="py-16 text-center text-slate-400 text-xs font-bold space-y-2">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#E6007E]" />
                <p>جارٍ تحميل بيانات الموردين والمندوبين...</p>
              </div>
            ) : filteredSuppliers.length === 0 ? (
              <div className="py-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-3">
                <Users className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-600">لم يتم العثور على موردين أو مندوبين مسجلين</p>
                <button
                  type="button"
                  onClick={() => setIsAddPartyModalOpen(true)}
                  className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-black transition inline-flex items-center gap-1.5 shadow-2xs"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>إضافة أول مندوب / مورد</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-100/70 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <th className="py-3 px-4">المندوب والشركة</th>
                      <th className="py-3 px-3">التصنيف والهاتف</th>
                      <th className="py-3 px-3 text-slate-600">إجمالي الذمم</th>
                      <th className="py-3 px-3 text-emerald-600">المسدد</th>
                      <th className="py-3 px-4 text-rose-600">الرصيد المتبقي</th>
                      <th className="py-3 px-4 text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSuppliers.map((supplier) => (
                      <tr key={supplier.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 text-sm">{supplier.name}</div>
                          {supplier.companyName && (
                            <div className="text-[11px] text-slate-500">{supplier.companyName}</div>
                          )}
                          {supplier.openingDebtFils > 0 && (
                            <span className="inline-block mt-0.5 text-[9px] px-1.5 py-0.2 rounded-sm bg-amber-50 text-amber-700 font-mono">
                              افتتاحي: {filsToDisplay(supplier.openingDebtFils)} د.أ
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <span className="inline-block text-[10px] px-2 py-0.5 rounded-full bg-slate-100 font-bold text-slate-700">
                            {supplier.category || 'عام'}
                          </span>
                          {supplier.phone && (
                            <div className="text-[11px] font-mono text-slate-500 mt-1" dir="ltr">{supplier.phone}</div>
                          )}
                        </td>

                        <td className="py-3 px-3 font-mono font-bold text-slate-700">
                          {filsToDisplay(supplier.totalObligationsFils)} د.أ
                        </td>

                        <td className="py-3 px-3 font-mono font-bold text-emerald-600">
                          {filsToDisplay(supplier.totalPaidFils)} د.أ
                        </td>

                        <td className="py-3 px-4 font-mono font-black text-sm">
                          {supplier.remainingDebtFils > 0 ? (
                            <span className="text-rose-600">{filsToDisplay(supplier.remainingDebtFils)} د.أ</span>
                          ) : (
                            <span className="text-emerald-600 text-xs flex items-center gap-1 font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              خالص الذمة
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            {supplier.remainingDebtFils > 0 && (
                              <button
                                type="button"
                                onClick={() => openPaymentForParty(supplier)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shadow-2xs cursor-pointer"
                              >
                                <CreditCard className="w-3 h-3" />
                                <span>تسديد</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setStatementPartyId(supplier.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                            >
                              <FileText className="w-3 h-3 text-[#E6007E]" />
                              <span>كشف الحساب</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 2: STORE DEBTS */}
        {activeSubTab === 'store_debts' && (
          <div className="p-4 sm:p-5 space-y-4">
            {loading ? (
              <div className="py-16 text-center text-slate-400 text-xs font-bold">جارٍ تحميل ديون المحل...</div>
            ) : filteredStoreDebts.length === 0 ? (
              <div className="py-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-3">
                <Building2 className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-600">لا توجد ديون أو التزامات أخرى مسجلة على المحل حالياً</p>
                <button
                  type="button"
                  onClick={() => setIsAddDebtModalOpen(true)}
                  className="px-4 py-2 bg-amber-600 text-white rounded-xl text-xs font-bold hover:bg-amber-700 transition inline-flex items-center gap-1.5 shadow-2xs"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>تسجيل التزام مالي جديد (إيجار/قرض/تجهيزات)</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-100/70 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <th className="py-3 px-4">رقم الدين</th>
                      <th className="py-3 px-3">الجهة / الدائن</th>
                      <th className="py-3 px-3">البيان والنوع</th>
                      <th className="py-3 px-3">المبلغ الإجمالي</th>
                      <th className="py-3 px-3 text-rose-600">المتبقي</th>
                      <th className="py-3 px-3">موعد الاستحقاق</th>
                      <th className="py-3 px-3 text-center">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStoreDebts.map((debt) => (
                      <tr key={debt.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{debt.obligationNumber}</td>
                        <td className="py-3 px-3 font-bold text-slate-900">{debt.partyName}</td>
                        <td className="py-3 px-3 text-slate-700">{debt.description}</td>
                        <td className="py-3 px-3 font-mono font-bold">{filsToDisplay(debt.totalAmountFils)} د.أ</td>
                        <td className="py-3 px-3 font-mono font-black text-rose-600">
                          {filsToDisplay(debt.remainingFils)} د.أ
                        </td>
                        <td className="py-3 px-3 text-slate-500 font-mono text-[11px]">
                          {debt.dueDate ? debt.dueDate.split('T')[0] : 'غير محدد'}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            debt.status === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700'
                              : debt.status === 'OVERDUE'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}>
                            {debt.status === 'PAID' ? 'مسدد بالكامل' : debt.status === 'OVERDUE' ? 'متأخر' : 'غير مسدد'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 3: STORE RECEIVABLES */}
        {activeSubTab === 'receivables' && (
          <div className="p-4 sm:p-5 space-y-4">
            {loading ? (
              <div className="py-16 text-center text-slate-400 text-xs font-bold">جارٍ تحميل المبالغ المستحقة للمحل...</div>
            ) : filteredReceivables.length === 0 ? (
              <div className="py-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-3">
                <ArrowDownLeft className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-600">لا توجد ذمم أو مبالغ مستحقة لصالح المحل حالياً</p>
                <button
                  type="button"
                  onClick={() => setIsAddReceivableModalOpen(true)}
                  className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition inline-flex items-center gap-1.5 shadow-2xs"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>تسجيل ذمة لصالح المحل (سلفة مؤقتة للغير)</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-100/70 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <th className="py-3 px-4">رقم السند</th>
                      <th className="py-3 px-3">الجهة / المدين</th>
                      <th className="py-3 px-3">البيان والسبب</th>
                      <th className="py-3 px-3">المبلغ الإجمالي</th>
                      <th className="py-3 px-3 text-blue-600">المتبقي للتحصيل</th>
                      <th className="py-3 px-4 text-center">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredReceivables.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{rec.obligationNumber}</td>
                        <td className="py-3 px-3 font-bold text-slate-900">{rec.partyName}</td>
                        <td className="py-3 px-3 text-slate-700">{rec.description}</td>
                        <td className="py-3 px-3 font-mono font-bold">{filsToDisplay(rec.totalAmountFils)} د.أ</td>
                        <td className="py-3 px-3 font-mono font-black text-blue-600">
                          {filsToDisplay(rec.remainingFils)} د.أ
                        </td>
                        <td className="py-3 px-4 text-center">
                          {rec.remainingFils > 0 ? (
                            <button
                              type="button"
                              onClick={() => openCollectModal(rec)}
                              className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1 mx-auto shadow-2xs"
                            >
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                              <span>تحصيل المبلغ</span>
                            </button>
                          ) : (
                            <span className="text-emerald-600 font-bold text-xs flex items-center justify-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              تم التحصيل
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 4: PAYMENTS & RECEIPTS LOG */}
        {activeSubTab === 'payments_log' && (
          <div className="p-4 sm:p-5 space-y-4">
            {loading ? (
              <div className="py-16 text-center text-slate-400 text-xs font-bold">جارٍ تحميل سجل التسديدات...</div>
            ) : filteredPayments.length === 0 ? (
              <div className="py-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <FileText className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-600">لا توجد عمليات تسديد أو تحصيل مسجلة بعد</p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-100/70 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <th className="py-3 px-4">رقم السند</th>
                      <th className="py-3 px-3">التاريخ والوقت</th>
                      <th className="py-3 px-3">الجهة المستفيدة</th>
                      <th className="py-3 px-3">النوع</th>
                      <th className="py-3 px-3">مصدر الأموال</th>
                      <th className="py-3 px-3">المبلغ</th>
                      <th className="py-3 px-3">الموظف المسؤول</th>
                      <th className="py-3 px-3">ملاحظات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/60 transition">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{p.paymentNumber}</td>
                        <td className="py-3 px-3 text-slate-500 font-mono text-[11px]">
                          {p.paidAt.split('T')[0]} {p.paidAt.split('T')[1]?.slice(0, 5)}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900">{p.partyName}</td>
                        <td className="py-3 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            p.type === 'PAYMENT_OUT' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                          }`}>
                            {p.type === 'PAYMENT_OUT' ? 'تسديد دفعة' : 'تحصيل وارد'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                            {p.paymentSource === 'CASHIER_DRAWER' ? (
                              <>
                                <Wallet className="w-3 h-3 text-emerald-600" />
                                <span>صندوق الكاشير</span>
                              </>
                            ) : p.paymentSource === 'BANK_TRANSFER' ? (
                              <>
                                <Landmark className="w-3 h-3 text-blue-600" />
                                <span>حساب بنكي</span>
                              </>
                            ) : (
                              <>
                                <User className="w-3 h-3 text-purple-600" />
                                <span>مال شخصي للمالك</span>
                              </>
                            )}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-sm">
                          <span className={p.type === 'PAYMENT_OUT' ? 'text-rose-600' : 'text-emerald-600'}>
                            {p.type === 'PAYMENT_OUT' ? '-' : '+'}{filsToDisplay(p.amountFils)} د.أ
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-600">{p.employeeName}</td>
                        <td className="py-3 px-3 text-slate-500 text-[11px]">{p.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==================================================================== */}
      {/* MODAL 1: RECORD SUPPLIER PURCHASE (شراء بضاعة على الذمة)              */}
      {/* ==================================================================== */}
      {isPurchaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden my-auto text-slate-800">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-[#E6007E]" />
                <h3 className="font-black text-sm text-slate-900">تسجيل عملية شراء بضاعة من مندوب</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPurchaseModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePurchaseSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">المورد أو المندوب المسجل: *</label>
                <select
                  value={purchasePartyId}
                  onChange={(e) => setPurchasePartyId(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-[#E6007E]"
                >
                  <option value="">-- اختاري المندوب --</option>
                  {data?.parties.filter(p => p.type === 'SUPPLIER').map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.companyName ? `(${p.companyName})` : ''} - الرصيد الحالي: {filsToDisplay(p.remainingDebtFils)} د.أ
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">إجمالي الفاتورة (د.أ): *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="مثال: 300.000"
                    value={purchaseTotalJod}
                    onChange={(e) => setPurchaseTotalJod(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#E6007E]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">المدفوع فوراً (د.أ):</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    placeholder="0.000 إذا كانت كاملة بالدين"
                    value={purchasePaidJod}
                    onChange={(e) => setPurchasePaidJod(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#E6007E]"
                  />
                </div>
              </div>

              {/* Dynamic Calculation Highlight Box */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between font-bold">
                  <span className="text-slate-600">المبلغ المسجل على الذمة:</span>
                  <span className="font-mono text-sm text-rose-600 font-black">{purchaseRemainingJod} د.أ</span>
                </div>
                {parseFloat(purchasePaidJod) > 0 && (
                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-200">
                    <span className="text-slate-600">المبلغ الخارج من الصندوق/البنك فوراً:</span>
                    <span className="font-mono font-bold text-emerald-600">{purchasePaidJod} د.أ</span>
                  </div>
                )}
              </div>

              {parseFloat(purchasePaidJod) > 0 && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">مصدر الدفعة الفورية:</label>
                  <select
                    value={purchaseSource}
                    onChange={(e) => setPurchaseSource(e.target.value as any)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-[#E6007E]"
                  >
                    <option value="CASHIER_DRAWER">💵 صندوق الكاشير (يُخصم من وردية اليوم)</option>
                    <option value="BANK_TRANSFER">🏦 حساب بنكي / محفظة إلكترونية (لا يؤثر على الكاشير)</option>
                    <option value="OWNER_PERSONAL">👤 من المال الشخصي للمالك (تمويل شخصي خارج الكاشير)</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم فاتورة المورد (ورقي):</label>
                  <input
                    type="text"
                    placeholder="اختياري (مثال: INV-9842)"
                    value={purchaseInvoiceRef}
                    onChange={(e) => setPurchaseInvoiceRef(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">موعد الاستحقاق المتفق عليه:</label>
                  <input
                    type="date"
                    value={purchaseDueDate}
                    onChange={(e) => setPurchaseDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">وصف البضاعة والملاحظات:</label>
                <input
                  type="text"
                  placeholder="مثال: كرتونة عطور فرنسية ومكياج روز بيري"
                  value={purchaseDescription}
                  onChange={(e) => setPurchaseDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsPurchaseModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-black text-white font-black flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>اعتماد وتسجيل الفاتورة</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: SETTLE SUPPLIER DEBT (تسديد ذمة مورد أو التزام)              */}
      {/* ==================================================================== */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden my-auto text-slate-800">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                <h3 className="font-black text-sm text-slate-900">تسجيل تسديد ذمة لمورد / دائن</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePaymentSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">المورد أو الجهة المستحقة: *</label>
                <select
                  value={paymentPartyId}
                  onChange={(e) => setPaymentPartyId(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-[#E6007E]"
                >
                  <option value="">-- اختاري الجهة --</option>
                  {data?.parties.filter(p => p.remainingDebtFils > 0).map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} (المتبقي عليه: {filsToDisplay(p.remainingDebtFils)} د.أ)
                    </option>
                  ))}
                </select>
              </div>

              {currentPartyOutstandingFils > 0 && (
                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-center justify-between">
                  <span className="text-amber-800 font-bold">الرصيد المستحق قبل التسديد:</span>
                  <span className="font-mono text-sm font-black text-amber-900">
                    {filsToDisplay(currentPartyOutstandingFils)} د.أ
                  </span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">مبلغ التسديد (د.أ): *</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  placeholder="أدخلي المبلغ"
                  value={paymentAmountJod}
                  onChange={(e) => setPaymentAmountJod(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">مصدر أموال التسديد: *</label>
                <div className="space-y-2 mt-1">
                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="radio"
                      name="source"
                      value="CASHIER_DRAWER"
                      checked={paymentSource === 'CASHIER_DRAWER'}
                      onChange={() => setPaymentSource('CASHIER_DRAWER')}
                      className="text-[#E6007E] focus:ring-[#E6007E]"
                    />
                    <div className="text-xs">
                      <span className="font-bold block text-slate-900">💵 صندوق الكاشير</span>
                      <span className="text-[10px] text-slate-500">تسجيل حركة نقدية خارجة من وردية الكاشير الحالية مباشرة.</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="radio"
                      name="source"
                      value="BANK_TRANSFER"
                      checked={paymentSource === 'BANK_TRANSFER'}
                      onChange={() => setPaymentSource('BANK_TRANSFER')}
                      className="text-[#E6007E] focus:ring-[#E6007E]"
                    />
                    <div className="text-xs">
                      <span className="font-bold block text-slate-900">🏦 حساب بنكي أو محفظة إلكترونية</span>
                      <span className="text-[10px] text-slate-500">تخفيض الذمة دون التأثير على صندوق كاشير المعرض.</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="radio"
                      name="source"
                      value="OWNER_PERSONAL"
                      checked={paymentSource === 'OWNER_PERSONAL'}
                      onChange={() => setPaymentSource('OWNER_PERSONAL')}
                      className="text-[#E6007E] focus:ring-[#E6007E]"
                    />
                    <div className="text-xs">
                      <span className="font-bold block text-slate-900">👤 من المال الشخصي لصاحب المحل</span>
                      <span className="text-[10px] text-slate-500">تمويل شخصي يسدد ذمة المورد ويثبت حق المالك دون لمس الصندوق.</span>
                    </div>
                  </label>
                </div>
              </div>

              {currentPartyOutstandingFils > 0 && parseFloat(paymentAmountJod) > 0 && (
                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between">
                  <span className="text-emerald-800 font-bold">الرصيد المتبقي بعد التسديد:</span>
                  <span className="font-mono text-sm font-black text-emerald-900">{paymentRemainingBalanceJod} د.أ</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">مرجع الإيصال أو الملاحظات:</label>
                <input
                  type="text"
                  placeholder="مثال: وصل استلام رقم 4581 أو سداد دفعة أسبوعية"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>اعتماد عملية التسديد</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 3: ADD PARTY (مندوب أو مورد جديد)                              */}
      {/* ==================================================================== */}
      {isAddPartyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden my-auto text-slate-800">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#E6007E]" />
                <h3 className="font-black text-sm text-slate-900">إضافة مندوب أو مورد جديد</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddPartyModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddPartySubmit} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">اسم المندوب أو الشخص: *</label>
                <input
                  type="text"
                  placeholder="مثال: مندوب المكياج - أحمد"
                  value={newPartyName}
                  onChange={(e) => setNewPartyName(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">اسم الشركة الموردة:</label>
                  <input
                    type="text"
                    placeholder="اختياري"
                    value={newPartyCompany}
                    onChange={(e) => setNewPartyCompany(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الهاتف للتواصل:</label>
                  <input
                    type="text"
                    placeholder="07xxxxxxxx"
                    value={newPartyPhone}
                    onChange={(e) => setNewPartyPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">نوع المنتجات أو البضاعة:</label>
                  <input
                    type="text"
                    placeholder="مكياج / عطور / عناية"
                    value={newPartyCategory}
                    onChange={(e) => setNewPartyCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الرصيد الافتتاحي السابق (د.أ):</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    placeholder="0.000"
                    value={newPartyOpeningJod}
                    onChange={(e) => setNewPartyOpeningJod(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-[#E6007E]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات إضافية:</label>
                <textarea
                  rows={2}
                  placeholder="ملاحظات حول طريقة التسديد أو أيام الزيارة..."
                  value={newPartyNotes}
                  onChange={(e) => setNewPartyNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddPartyModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#E6007E] hover:bg-[#c9006e] text-white font-black flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>حفظ المندوب</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 4: ADD STORE DEBT (تسجيل دين أو التزام على المحل)             */}
      {/* ==================================================================== */}
      {isAddDebtModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden my-auto text-slate-800">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-600" />
                <h3 className="font-black text-sm text-slate-900">تسجيل التزام مالي أو دين على المحل</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddDebtModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddDebtSubmit} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">نوع الالتزام أو الدين: *</label>
                <select
                  value={debtCategory}
                  onChange={(e) => setDebtCategory(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-[#E6007E]"
                >
                  <option value="إيجارات مستحقة">🏠 إيجار المحل غير المدفوع</option>
                  <option value="فواتير خدمات">⚡ فواتير كهرباء أو ماء أو إنترنت متأخرة</option>
                  <option value="قروض">💳 قروض أو مبالغ مقترضة للمحل</option>
                  <option value="تجهيزات المحل">🛋️ أثاث وتجهيزات وكاشير بالتقسيط</option>
                  <option value="مستحقات موظفين">👥 مستحقات ورواتب موظفين مؤجلة</option>
                  <option value="ديون لصاحب المحل">👤 مبالغ دفعها صاحب المحل من جيبه لصالحه</option>
                  <option value="أخرى">📝 التزامات أخرى متنوعة</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">اسم الجهة الدائنة أو المستفيد: *</label>
                <input
                  type="text"
                  placeholder="مثال: مالك العقار / شركة الكهرباء"
                  value={debtCreditorName}
                  onChange={(e) => setDebtCreditorName(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">مبلغ الالتزام (د.أ): *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="0.000"
                    value={debtAmountJod}
                    onChange={(e) => setDebtAmountJod(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#E6007E]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">موعد الاستحقاق:</label>
                  <input
                    type="date"
                    value={debtDueDate}
                    onChange={(e) => setDebtDueDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">بيان وتفاصيل الدين:</label>
                <input
                  type="text"
                  placeholder="مثال: إيجار شهر تشرين الثاني 2026"
                  value={debtDescription}
                  onChange={(e) => setDebtDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddDebtModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>تسجيل الالتزام</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 5: ADD STORE RECEIVABLE (ذمة لصالح المحل لدى الغير)            */}
      {/* ==================================================================== */}
      {isAddReceivableModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden my-auto text-slate-800">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <ArrowDownLeft className="w-5 h-5 text-blue-600" />
                <h3 className="font-black text-sm text-slate-900">تسجيل مبلغ مستحق لصالح المحل (سلفة للغير)</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddReceivableModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddReceivableSubmit} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">اسم الشخص أو المدين: *</label>
                <input
                  type="text"
                  placeholder="مثال: سلفة للأخ محمد / أمانة مؤقتة"
                  value={recDebtorName}
                  onChange={(e) => setRecDebtorName(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">المبلغ المستحق (د.أ): *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    placeholder="0.000"
                    value={recAmountJod}
                    onChange={(e) => setRecAmountJod(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#E6007E]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الهاتف:</label>
                  <input
                    type="text"
                    placeholder="اختياري"
                    value={recPhone}
                    onChange={(e) => setRecPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">بيان وتفاصيل الذمة:</label>
                <input
                  type="text"
                  placeholder="مثال: أخذ مبلغ من الصندوق لاستخدامه وسيُعاد لاحقاً"
                  value={recDescription}
                  onChange={(e) => setRecDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-blue-900">
                  <input
                    type="checkbox"
                    checked={recTakenFromDrawer}
                    onChange={(e) => setRecTakenFromDrawer(e.target.checked)}
                    className="text-blue-600 rounded-sm focus:ring-blue-500"
                  />
                  <span>تم سحب هذا المبلغ من صندوق الكاشير فعلياً</span>
                </label>
                <p className="text-[10px] text-blue-700 mt-1 mr-5">
                  سيتم خصمه من النقد المتوقع بالوردية الحالية وتسجيله كذمة للمحل وليس كمصروف تالف.
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddReceivableModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>تسجيل الذمة</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 6: COLLECT RECEIVABLE (تحصيل ذمة لصالح المحل)                  */}
      {/* ==================================================================== */}
      {isCollectReceivableModalOpen && selectedReceivableForCollection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden my-auto text-slate-800">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <ArrowDownLeft className="w-5 h-5 text-emerald-600" />
                <h3 className="font-black text-sm text-slate-900">تحصيل ذمة مستحقة لصالح المحل</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCollectReceivableModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCollectSubmit} className="p-5 space-y-3.5 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] text-slate-500 font-bold block">الجهة / المدين:</span>
                <span className="text-sm font-black text-slate-900 block">{selectedReceivableForCollection.partyName}</span>
                <span className="text-xs text-slate-600 block mt-0.5">{selectedReceivableForCollection.description}</span>
                <span className="text-xs font-mono font-bold text-blue-600 block mt-1">
                  المتبقي: {filsToDisplay(selectedReceivableForCollection.remainingFils)} د.أ
                </span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">المبلغ المحصل فعلياً (د.أ): *</label>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  placeholder="0.000"
                  value={collectAmountJod}
                  onChange={(e) => setCollectAmountJod(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-emerald-900">
                  <input
                    type="checkbox"
                    checked={collectDepositedInDrawer}
                    onChange={(e) => setCollectDepositedInDrawer(e.target.checked)}
                    className="text-emerald-600 rounded-sm focus:ring-emerald-500"
                  />
                  <span>إيداع المبلغ المحصل في صندوق الكاشير نقداً (CASH_IN)</span>
                </label>
                <p className="text-[10px] text-emerald-700 mt-1 mr-5">
                  سيزداد النقد المتوقع بالوردية الحالية بمقدار هذا المبلغ.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات التحصيل:</label>
                <input
                  type="text"
                  placeholder="مثال: استرداد السلفة نقداً بالكامل"
                  value={collectNotes}
                  onChange={(e) => setCollectNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-[#E6007E]"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCollectReceivableModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>تأكيد التحصيل</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* STATEMENT MODAL (كشف الحساب التفصيلي مع تصدير PDF)                  */}
      {/* ==================================================================== */}
      {statementPartyId && (
        <AccountStatementModal
          partyId={statementPartyId}
          isOpen={!!statementPartyId}
          onClose={() => setStatementPartyId(null)}
        />
      )}
    </div>
  );
}

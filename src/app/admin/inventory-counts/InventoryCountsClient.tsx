'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  Boxes, Plus, Search, Calendar, FileText, CheckCircle2, 
  Clock, Archive, AlertCircle, Trash2, ArrowUpRight, 
  TrendingUp, DollarSign, Layers, ShieldCheck, Printer,
  RefreshCw, X, Loader2, Sparkles, Filter, Camera
} from 'lucide-react';
import { 
  createInventoryCountAction, 
  deleteInventoryCountAction,
  createInventoryCountRevisionAction 
} from '@/actions/inventory-counts';
import { CameraBarcodeScannerModal } from '@/components/CameraBarcodeScannerModal';

interface InventoryCountItemSummary {
  id: string;
  referenceNumber: string;
  title: string;
  countDate: string;
  type: string;
  status: string;
  notes: string | null;
  createdBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  revisionOfId: string | null;
  itemsCount: number;
  revisionsCount: number;
  summary: {
    distinctProductsCount: number;
    totalQuantity: number;
    totalValidQuantity: number;
    totalExpiredQuantity: number;
    totalDamagedQuantity: number;
    totalNearExpiryQuantity: number;
    totalCostValue: number;
    validCostValue: number;
    totalLossesValue: number;
    expectedSalesValue: number;
    grossPotentialProfit: number;
    profitAfterLosses: number;
    missingCostCount: number;
  };
}

export default function InventoryCountsClient({ initialCounts }: { initialCounts: any[] }) {
  const router = useRouter();
  const [counts, setCounts] = useState<InventoryCountItemSummary[]>(initialCounts || []);
  const [activeTab, setActiveTab] = useState<'ALL' | 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'ARCHIVED'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  
  // Camera Barcode Scanner state
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const handleCameraScan = (scannedCode: string) => {
    const code = scannedCode.trim();
    if (!code) return;

    // Check if there is an active draft or in-review count
    const activeDraft = counts.find(c => c.status === 'DRAFT' || c.status === 'IN_REVIEW');
    if (activeDraft) {
      router.push(`/admin/inventory-counts/${activeDraft.id}/edit`);
    } else {
      setSearchTerm(code);
    }
  };
  
  // Create Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newType, setNewType] = useState<'FULL' | 'PARTIAL' | 'CUSTOM'>('FULL');
  const [newNotes, setNewNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Delete / Revision state
  const [busyCountId, setBusyCountId] = useState<string | null>(null);

  // Overall Statistics
  const stats = useMemo(() => {
    const totalRecords = counts.length;
    const drafts = counts.filter(c => c.status === 'DRAFT').length;
    const inReview = counts.filter(c => c.status === 'IN_REVIEW').length;
    const approved = counts.filter(c => c.status === 'APPROVED');
    const archived = counts.filter(c => c.status === 'ARCHIVED').length;
    
    // Latest approved
    const latestApproved = approved.sort((a, b) => new Date(b.countDate).getTime() - new Date(a.countDate).getTime())[0] || null;

    return {
      totalRecords,
      drafts,
      inReview,
      approvedCount: approved.length,
      archived,
      latestApprovedDate: latestApproved ? new Date(latestApproved.countDate).toLocaleDateString('ar-JO', { year: 'numeric', month: 'short', day: 'numeric' }) : 'لا يوجد بعد'
    };
  }, [counts]);

  // Filtered List
  const filteredCounts = useMemo(() => {
    return counts.filter(c => {
      if (activeTab !== 'ALL' && c.status !== activeTab) {
        return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const matchesRef = c.referenceNumber.toLowerCase().includes(q);
        const matchesTitle = c.title.toLowerCase().includes(q);
        const matchesNotes = c.notes?.toLowerCase().includes(q) || false;
        return matchesRef || matchesTitle || matchesNotes;
      }
      return true;
    });
  }, [counts, activeTab, searchTerm]);

  // Handle Create Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setErrorMsg('يرجى إدخال اسم أو عنوان الجرد');
      return;
    }
    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const res = await createInventoryCountAction({
        title: newTitle.trim(),
        countDate: newDate,
        type: newType,
        notes: newNotes.trim() || undefined
      });

      if (res.success && res.count) {
        setIsCreateOpen(false);
        router.push(`/admin/inventory-counts/${res.count.id}/edit`);
      } else {
        setErrorMsg((res as any).error || 'فشل إنشاء سجل الجرد');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Delete Draft
  const handleDeleteDraft = async (id: string, refNum: string) => {
    if (!confirm(`هل أنت متأكد من حذف مسودة الجرد رقم ${refNum}؟ لا يمكن التراجع عن هذه الخطوة.`)) {
      return;
    }
    setBusyCountId(id);
    try {
      const res = await deleteInventoryCountAction(id);
      if (res.success) {
        setCounts(prev => prev.filter(c => c.id !== id));
      } else {
        alert(res.error || 'فشل حذف المسودة');
      }
    } catch (err: any) {
      alert(err.message || 'حدث خطأ أثناء الحذف');
    } finally {
      setBusyCountId(null);
    }
  };

  // Handle Create Revision
  const handleCreateRevision = async (id: string, refNum: string) => {
    if (!confirm(`هل ترغب في إنشاء نسخة تصحيحية مرتبطة بالجرد المعتمد ${refNum}؟ سيتم نسخ جميع الأصناف لمسودة جديدة مع الاحتفاظ بالأصل التاريخي.`)) {
      return;
    }
    setBusyCountId(id);
    try {
      const res = await createInventoryCountRevisionAction(id);
      if (res.success && res.count) {
        router.push(`/admin/inventory-counts/${res.count.id}/edit`);
      } else {
        alert(res.error || 'فشل إنشاء النسخة التصحيحية');
      }
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setBusyCountId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 py-6" dir="rtl">
      {/* Top Banner & Header */}
      <div className="bg-gradient-to-r from-zinc-950 via-zinc-900 to-zinc-950 border border-zinc-800 rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden shadow-2xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-[#E6007E]/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E6007E]/20 border border-[#E6007E]/30 text-pink-300 text-xs font-bold mb-3">
              <Boxes className="w-4 h-4 text-[#E6007E]" />
              <span>نظام الجرد الفعلي للمخزون • GHAZAL PHYSICAL COUNT</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-heading font-black tracking-tight text-white mb-2">
              الجرد الفعلي للمخزون والموجودات
            </h1>
            <p className="text-zinc-400 text-sm max-w-2xl leading-relaxed">
              توثيق دقيق للموجودات الفعلية في المحل، وتقييمها مالياً بالتكلفة والبيع، واحتساب خسائر التالف والمنتهي دون أي تأثير على حركة المبيعات أو الكاشير.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => {
                setNewTitle(`الجرد الفعلي ${new Date().getFullYear()}`);
                setIsCreateOpen(true);
              }}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#E6007E] to-[#C4006B] hover:from-[#c2006a] hover:to-[#a00057] text-white font-bold text-sm shadow-lg shadow-pink-500/25 active:scale-95 transition-all flex items-center gap-2 cursor-pointer border border-pink-400/30"
            >
              <Plus className="w-5 h-5" />
              <span>إنشاء جرد جديد</span>
            </button>
          </div>
        </div>
      </div>

      {/* Overview Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 text-xs font-bold mb-2">
            <span>سجلات الجرد</span>
            <Boxes className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="text-2xl font-black font-mono text-zinc-900">{stats.totalRecords}</div>
          <div className="text-[11px] text-zinc-400 mt-1 font-medium">إجمالي السجلات المؤرشفة والنشطة</div>
        </div>

        <div className="bg-white border border-amber-200/80 rounded-2xl p-4 shadow-xs bg-amber-50/20">
          <div className="flex items-center justify-between text-amber-700 text-xs font-bold mb-2">
            <span>المسودات النشطة</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black font-mono text-amber-900">{stats.drafts + stats.inReview}</div>
          <div className="text-[11px] text-amber-700/80 mt-1 font-medium">{stats.drafts} مسودة • {stats.inReview} قيد المراجعة</div>
        </div>

        <div className="bg-white border border-emerald-200/80 rounded-2xl p-4 shadow-xs bg-emerald-50/20">
          <div className="flex items-center justify-between text-emerald-700 text-xs font-bold mb-2">
            <span>الجرد المعتمد</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black font-mono text-emerald-900">{stats.approvedCount}</div>
          <div className="text-[11px] text-emerald-700/80 mt-1 font-medium">كشوفات معتمدة ومثبتة مالياً</div>
        </div>

        <div className="bg-white border border-pink-200/80 rounded-2xl p-4 shadow-xs bg-pink-50/20">
          <div className="flex items-center justify-between text-[#E6007E] text-xs font-bold mb-2">
            <span>آخر جرد معتمد</span>
            <Calendar className="w-4 h-4 text-[#E6007E]" />
          </div>
          <div className="text-sm font-black text-zinc-900 truncate mt-1">{stats.latestApprovedDate}</div>
          <div className="text-[11px] text-zinc-400 mt-1 font-medium">تاريخ الاعتماد الرسمي</div>
        </div>
      </div>

      {/* Search and Tabs */}
      <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-zinc-100/80 rounded-xl overflow-x-auto">
            <button
              onClick={() => setActiveTab('ALL')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                activeTab === 'ALL'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              الكل ({counts.length})
            </button>
            <button
              onClick={() => setActiveTab('DRAFT')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                activeTab === 'DRAFT'
                  ? 'bg-amber-100 text-amber-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              المسودات ({stats.drafts})
            </button>
            <button
              onClick={() => setActiveTab('IN_REVIEW')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                activeTab === 'IN_REVIEW'
                  ? 'bg-blue-100 text-blue-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              قيد المراجعة ({stats.inReview})
            </button>
            <button
              onClick={() => setActiveTab('APPROVED')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                activeTab === 'APPROVED'
                  ? 'bg-emerald-100 text-emerald-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              المعتمد ({stats.approvedCount})
            </button>
            <button
              onClick={() => setActiveTab('ARCHIVED')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                activeTab === 'ARCHIVED'
                  ? 'bg-zinc-200 text-zinc-800 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              المؤرشف ({stats.archived})
            </button>
          </div>

          {/* Search Box & Camera Scan */}
          <div className="flex items-center gap-2 min-w-[280px]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="البحث برقم الجرد أو العنوان أو الباركود..."
                className="w-full h-10 pr-9 pl-8 text-xs font-bold rounded-xl border border-zinc-200 bg-zinc-50 focus:bg-white focus:border-[#E6007E] focus:outline-none transition"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsCameraOpen(true)}
              className="h-10 px-3.5 rounded-xl bg-gradient-to-r from-[#E6007E] to-[#C4006B] text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-pink-600/20 hover:brightness-105 active:scale-95 transition cursor-pointer shrink-0"
              title="مسح باركود بالكاميرا للبحث أو فتح الجرد النشط"
            >
              <Camera className="w-4 h-4" />
              <span className="hidden sm:inline">مسح بالكاميرا</span>
            </button>
          </div>
        </div>

        {/* Counts List / Table */}
        {filteredCounts.length === 0 ? (
          <div className="text-center py-12 px-4 border-2 border-dashed border-zinc-200 rounded-2xl bg-zinc-50/50">
            <Boxes className="w-12 h-12 text-zinc-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-zinc-800 mb-1">لا توجد سجلات جرد تطابق البحث</h3>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto mb-4">
              يمكنك بدء عملية جرد جديدة في أي وقت لتوثيق أصناف المحل وحالتها وقيمتها المالية.
            </p>
            <button
              onClick={() => {
                setNewTitle(`الجرد الفعلي ${new Date().getFullYear()}`);
                setIsCreateOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-zinc-900 text-white font-bold text-xs hover:bg-black transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إنشاء جرد جديد الآن</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-4 sm:mx-0">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-400 font-bold bg-zinc-50/80">
                  <th className="py-3 px-4">رقم الجرد</th>
                  <th className="py-3 px-4">عنوان السجل</th>
                  <th className="py-3 px-4">تاريخ الجرد</th>
                  <th className="py-3 px-4 text-center">النوع</th>
                  <th className="py-3 px-4 text-center">الحالة</th>
                  <th className="py-3 px-4 text-center">الأصناف والقطع</th>
                  <th className="py-3 px-4 text-center">قيمة الموجودات (تكلفة)</th>
                  <th className="py-3 px-4 text-center">الخسائر التقديرية</th>
                  <th className="py-3 px-4 text-center">المسؤول</th>
                  <th className="py-3 px-4 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredCounts.map(count => {
                  const isApproved = count.status === 'APPROVED';
                  const isDraft = count.status === 'DRAFT';
                  const isInReview = count.status === 'IN_REVIEW';
                  const isArchived = count.status === 'ARCHIVED';

                  return (
                    <tr 
                      key={count.id} 
                      className="hover:bg-zinc-50/80 transition-colors group"
                    >
                      {/* Reference Number */}
                      <td className="py-3 px-4 font-mono font-bold text-zinc-900 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 bg-zinc-100 text-zinc-800 px-2 py-0.5 rounded-md border border-zinc-200/80">
                          {count.referenceNumber}
                        </span>
                        {count.revisionOfId && (
                          <span className="mr-1.5 text-[10px] text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200 font-sans">
                            تصحيح
                          </span>
                        )}
                      </td>

                      {/* Title */}
                      <td className="py-3 px-4 font-bold text-zinc-900">
                        <Link 
                          href={isDraft ? `/admin/inventory-counts/${count.id}/edit` : `/admin/inventory-counts/${count.id}`}
                          className="hover:text-[#E6007E] transition line-clamp-1 flex items-center gap-1.5"
                        >
                          <span>{count.title}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-[#E6007E] transition shrink-0" />
                        </Link>
                        {count.notes && (
                          <span className="text-[11px] text-zinc-400 font-normal line-clamp-1 mt-0.5">
                            {count.notes}
                          </span>
                        )}
                      </td>

                      {/* Date */}
                      <td className="py-3 px-4 text-zinc-600 whitespace-nowrap font-medium">
                        {new Date(count.countDate).toLocaleDateString('ar-JO', {
                          year: 'numeric',
                          month: 'numeric',
                          day: 'numeric'
                        })}
                      </td>

                      {/* Type */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-zinc-100 text-zinc-700">
                          {count.type === 'FULL' ? 'شامل' : count.type === 'PARTIAL' ? 'جزئي' : 'مخصص'}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {isDraft && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            <Clock className="w-3 h-3 text-amber-600" />
                            <span>مسودة</span>
                          </span>
                        )}
                        {isInReview && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                            <Clock className="w-3 h-3 text-blue-600" />
                            <span>قيد المراجعة</span>
                          </span>
                        )}
                        {isApproved && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>معتمد</span>
                          </span>
                        )}
                        {isArchived && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-zinc-100 text-zinc-700 border border-zinc-300">
                            <Archive className="w-3 h-3 text-zinc-500" />
                            <span>مؤرشف</span>
                          </span>
                        )}
                      </td>

                      {/* Items & Pieces */}
                      <td className="py-3 px-4 text-center whitespace-nowrap font-mono">
                        <span className="font-bold text-zinc-900">{count.summary.distinctProductsCount}</span>
                        <span className="text-zinc-400 text-[10px] mx-1">صنف</span>
                        <span className="text-zinc-400">/</span>
                        <span className="font-bold text-zinc-700 mr-1">{count.summary.totalQuantity}</span>
                        <span className="text-zinc-400 text-[10px] mr-0.5">قطعة</span>
                      </td>

                      {/* Total Cost Value */}
                      <td className="py-3 px-4 text-center whitespace-nowrap font-mono font-black text-zinc-900">
                        {count.summary.totalCostValue.toFixed(3)} د.أ
                      </td>

                      {/* Losses */}
                      <td className="py-3 px-4 text-center whitespace-nowrap font-mono">
                        {count.summary.totalLossesValue > 0 ? (
                          <span className="text-rose-600 font-bold bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                            -{count.summary.totalLossesValue.toFixed(3)} د.أ
                          </span>
                        ) : (
                          <span className="text-zinc-400">0.000 د.أ</span>
                        )}
                      </td>

                      {/* Responsible */}
                      <td className="py-3 px-4 text-center whitespace-nowrap text-zinc-600 font-medium">
                        {isApproved ? (count.approvedBy || count.createdBy || 'الإدارة') : (count.createdBy || 'المدير')}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* If draft or in_review: direct button to edit / count */}
                          {(isDraft || isInReview) && (
                            <Link
                              href={`/admin/inventory-counts/${count.id}/edit`}
                              className="px-2.5 py-1.5 rounded-lg bg-[#E6007E]/10 hover:bg-[#E6007E] text-[#E6007E] hover:text-white font-bold text-xs transition flex items-center gap-1"
                              title="استكمال وإدخال الكميات"
                            >
                              <span>تعديل/عدّ</span>
                            </Link>
                          )}

                          {/* View details */}
                          <Link
                            href={`/admin/inventory-counts/${count.id}`}
                            className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs transition border border-zinc-200"
                            title="عرض تفاصيل الجرد"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </Link>

                          {/* Print / Reports */}
                          <Link
                            href={`/admin/inventory-counts/${count.id}/reports`}
                            className="p-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs transition border border-zinc-200"
                            title="معاينة وتصدير الكشوفات PDF"
                          >
                            <Printer className="w-3.5 h-3.5 text-zinc-600" />
                          </Link>

                          {/* If Approved: create revision option */}
                          {isApproved && (
                            <button
                              onClick={() => handleCreateRevision(count.id, count.referenceNumber)}
                              disabled={busyCountId === count.id}
                              className="p-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs transition border border-purple-200 cursor-pointer"
                              title="إنشاء نسخة تصحيحية مرتبطة"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* If Draft: allow delete */}
                          {isDraft && (
                            <button
                              onClick={() => handleDeleteDraft(count.id, count.referenceNumber)}
                              disabled={busyCountId === count.id}
                              className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-xs transition border border-red-200 cursor-pointer"
                              title="حذف المسودة"
                            >
                              {busyCountId === count.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL: CREATE NEW INVENTORY COUNT */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-zinc-100 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-pink-50 border border-pink-200 flex items-center justify-center text-[#E6007E]">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-900">بدء جرد فعلي جديد للمخزون</h3>
                  <p className="text-xs text-zinc-500">تبدأ القائمة فارغة وتضيف إليها المنتجات التي تقوم بعدّها فعلياً</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-full hover:bg-zinc-100 text-zinc-400 hover:text-zinc-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              {/* Title */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  اسم أو عنوان الجرد <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  placeholder="مثال: الجرد السنوي 2026 أو جرد قسم العطور"
                  required
                  className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-xs font-bold focus:border-[#E6007E] focus:outline-none transition"
                />
              </div>

              {/* Date & Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    تاريخ الجرد
                  </label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={e => setNewDate(e.target.value)}
                    required
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-300 text-xs font-bold focus:border-[#E6007E] focus:outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    نطاق الجرد
                  </label>
                  <select
                    value={newType}
                    onChange={e => setNewType(e.target.value as any)}
                    className="w-full h-11 px-3 rounded-xl border border-zinc-300 text-xs font-bold focus:border-[#E6007E] focus:outline-none transition bg-white"
                  >
                    <option value="FULL">شامل (كامل المحل)</option>
                    <option value="PARTIAL">جزئي (أقسام محددة)</option>
                    <option value="CUSTOM">مخصص / استثنائي</option>
                  </select>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  ملاحظات إضافية (اختياري)
                </label>
                <textarea
                  value={newNotes}
                  onChange={e => setNewNotes(e.target.value)}
                  rows={2}
                  placeholder="أي ملاحظات تخص الجرد، فريق العمل، أو سبب الجرد..."
                  className="w-full p-3 rounded-xl border border-zinc-300 text-xs font-medium focus:border-[#E6007E] focus:outline-none transition resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-zinc-300 text-zinc-700 font-bold text-xs hover:bg-zinc-50 transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-[#E6007E] hover:bg-[#c2006a] text-white font-bold text-xs shadow-md shadow-pink-500/20 active:scale-95 transition cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>إنشاء وبدء العدّ</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner Modal */}
      <CameraBarcodeScannerModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onScan={handleCameraScan}
        title="مسح وقراءة باركود المنتج بالكاميرا"
      />
    </div>
  );
}

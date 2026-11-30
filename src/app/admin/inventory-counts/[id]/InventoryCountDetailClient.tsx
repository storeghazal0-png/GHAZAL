'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  Boxes, ArrowRight, Printer, FileText, CheckCircle2, 
  Clock, Archive, RefreshCw, AlertTriangle, ShieldCheck, 
  Calendar, User, Tag, Download, ChevronLeft, Search,
  History, ArrowUpRight
} from 'lucide-react';
import { 
  createInventoryCountRevisionAction, 
  archiveInventoryCountAction 
} from '@/actions/inventory-counts';

export default function InventoryCountDetailClient({ count: initialCount }: { count: any }) {
  const router = useRouter();
  const [count, setCount] = useState(initialCount);
  const [activeTab, setActiveTab] = useState<'ITEMS' | 'AUDIT'>('ITEMS');
  const [searchTerm, setSearchTerm] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const isApproved = count.status === 'APPROVED';
  const isDraft = count.status === 'DRAFT';
  const isInReview = count.status === 'IN_REVIEW';
  const isArchived = count.status === 'ARCHIVED';

  // Handle Archive
  const handleArchive = async () => {
    if (!confirm('هل ترغب في أرشفة هذا السجل المعتمد؟ سيظل متاحاً دائماً للرجوع إليه والطباعة.')) {
      return;
    }
    setIsBusy(true);
    try {
      const res = await archiveInventoryCountAction(count.id);
      if (res.success) {
        setCount((prev: any) => ({ ...prev, status: 'ARCHIVED' }));
      } else {
        alert(res.error || 'فشل أرشفة السجل');
      }
    } catch (err: any) {
      alert(err.message || 'حدث خطأ');
    } finally {
      setIsBusy(false);
    }
  };

  // Handle Revision
  const handleCreateRevision = async () => {
    if (!confirm(`هل ترغب في إنشاء نسخة تصحيحية مرتبطة بالجرد المعتمد ${count.referenceNumber}؟`)) {
      return;
    }
    setIsBusy(true);
    try {
      const res = await createInventoryCountRevisionAction(count.id);
      if (res.success && res.count) {
        router.push(`/admin/inventory-counts/${res.count.id}/edit`);
      } else {
        alert(res.error || 'فشل إنشاء النسخة التصحيحية');
      }
    } catch (err: any) {
      alert(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsBusy(false);
    }
  };

  const filteredItems = (count.items || []).filter((it: any) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.trim().toLowerCase();
    return (
      it.productNameSnapshot.toLowerCase().includes(q) ||
      (it.barcodeSnapshot && it.barcodeSnapshot.toLowerCase().includes(q)) ||
      (it.categorySnapshot && it.categorySnapshot.toLowerCase().includes(q)) ||
      (it.variantSnapshot && it.variantSnapshot.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-20" dir="rtl">
      {/* Top Header Card */}
      <div className="bg-white border border-zinc-200/80 rounded-3xl p-6 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/inventory-counts"
              className="p-2.5 rounded-2xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition"
              title="الرجوع لسجلات الجرد"
            >
              <ArrowRight className="w-5 h-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-xs bg-zinc-100 px-2 py-0.5 rounded text-zinc-800 border border-zinc-200">
                  {count.referenceNumber}
                </span>

                {isApproved && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>كشف معتمد ومثبت رسمياً</span>
                  </span>
                )}
                {isDraft && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                    <span>مسودة جرد</span>
                  </span>
                )}
                {isInReview && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    <span>قيد المراجعة والتدقيق</span>
                  </span>
                )}
                {isArchived && (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-zinc-100 text-zinc-700 border border-zinc-300 flex items-center gap-1">
                    <Archive className="w-3.5 h-3.5 text-zinc-500" />
                    <span>مؤرشف</span>
                  </span>
                )}

                {count.revisionOf && (
                  <Link
                    href={`/admin/inventory-counts/${count.revisionOf.id}`}
                    className="text-xs text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200 font-bold hover:underline flex items-center gap-1"
                  >
                    <span>نسخة تصحيحية للجرد: {count.revisionOf.referenceNumber}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </Link>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-heading font-black text-zinc-900 mt-1">
                {count.title}
              </h1>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center flex-wrap gap-2.5 shrink-0">
            <Link
              href={`/admin/inventory-counts/${count.id}/reports`}
              className="px-4 py-2.5 rounded-xl bg-[#E6007E] hover:bg-[#c2006a] text-white font-bold text-xs shadow-md shadow-pink-500/20 active:scale-95 transition flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>تصدير وطباعة الكشوفات (PDF)</span>
            </Link>

            {(isDraft || isInReview) && (
              <Link
                href={`/admin/inventory-counts/${count.id}/edit`}
                className="px-4 py-2.5 rounded-xl border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 font-bold text-xs transition"
              >
                تعديل واستكمال العدّ
              </Link>
            )}

            {isApproved && (
              <>
                <button
                  onClick={handleCreateRevision}
                  disabled={isBusy}
                  className="px-4 py-2.5 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إنشاء نسخة تصحيحية</span>
                </button>

                <button
                  onClick={handleArchive}
                  disabled={isBusy}
                  className="px-4 py-2.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>أرشفة</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Metadata info */}
        <div className="flex flex-wrap items-center gap-y-2 gap-x-6 pt-3 border-t border-zinc-100 text-xs text-zinc-500 font-medium">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-zinc-400" />
            <span>تاريخ الجرد: </span>
            <span className="font-bold text-zinc-800 font-mono">
              {new Date(count.countDate).toLocaleDateString('ar-JO', { year: 'numeric', month: 'long', day: 'numeric' })}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <User className="w-4 h-4 text-zinc-400" />
            <span>المسؤول: </span>
            <span className="font-bold text-zinc-800">{count.createdBy || 'المدير'}</span>
          </div>

          {count.approvedBy && (
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>اعتماد الإدارة: </span>
              <span className="font-bold text-emerald-800">{count.approvedBy}</span>
              {count.approvedAt && (
                <span className="text-zinc-400 font-mono text-[11px]">
                  ({new Date(count.approvedAt).toLocaleDateString('ar-JO')})
                </span>
              )}
            </div>
          )}

          {count.notes && (
            <div className="text-zinc-600 w-full pt-1">
              <span className="font-bold text-zinc-700">ملاحظات: </span>
              <span>{count.notes}</span>
            </div>
          )}
        </div>
      </div>

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-xs">
          <div className="text-zinc-500 text-xs font-bold mb-1">المنتجات والقطع</div>
          <div className="text-xl font-black font-mono text-zinc-900">{count.summary.distinctProductsCount} صنف</div>
          <div className="text-[11px] text-zinc-500 font-mono mt-1">{count.summary.totalQuantity} قطعة إجمالية</div>
        </div>

        <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-xs bg-emerald-50/20">
          <div className="text-emerald-700 text-xs font-bold mb-1">القطع الصالحة</div>
          <div className="text-xl font-black font-mono text-emerald-900">{count.summary.totalValidQuantity} قطعة</div>
          <div className="text-[11px] text-emerald-700/80 font-mono mt-1">تكلفتها: {count.summary.validCostValue.toFixed(3)} د.أ</div>
        </div>

        <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-xs bg-rose-50/20">
          <div className="text-rose-700 text-xs font-bold mb-1">المنتهي والتالف</div>
          <div className="text-xl font-black font-mono text-rose-700">
            {count.summary.totalExpiredQuantity + count.summary.totalDamagedQuantity} قطعة
          </div>
          <div className="text-[11px] text-rose-700/80 font-mono mt-1">
            منتهية: {count.summary.totalExpiredQuantity} • تالفة: {count.summary.totalDamagedQuantity}
          </div>
        </div>

        <div className="bg-white border border-zinc-200/80 rounded-2xl p-4 shadow-xs">
          <div className="text-zinc-500 text-xs font-bold mb-1">إجمالي تكلفة الموجودات</div>
          <div className="text-xl font-black font-mono text-zinc-900">{count.summary.totalCostValue.toFixed(3)} د.أ</div>
          <div className="text-[11px] text-zinc-400 mt-1">تقييم الموجودات بالتكلفة</div>
        </div>

        <div className="bg-white border border-rose-200/80 rounded-2xl p-4 shadow-xs bg-rose-50/20">
          <div className="text-rose-800 text-xs font-bold mb-1">الخسائر التقديرية</div>
          <div className="text-xl font-black font-mono text-rose-600">-{count.summary.totalLossesValue.toFixed(3)} د.أ</div>
          <div className="text-[11px] text-rose-700/80 mt-1">خسارة التالف والمنتهي</div>
        </div>

        <div className="bg-white border border-pink-200/80 rounded-2xl p-4 shadow-xs bg-pink-50/20">
          <div className="text-[#E6007E] text-xs font-bold mb-1">القيمة البيعية المتوقعة</div>
          <div className="text-xl font-black font-mono text-[#E6007E]">{count.summary.expectedSalesValue.toFixed(3)} د.أ</div>
          <div className="text-[11px] text-zinc-500 font-mono mt-1">
            صافي بعد الخسارة: +{count.summary.profitAfterLosses.toFixed(3)} د.أ
          </div>
        </div>
      </div>

      {/* Tabs: Items / Audit Trail */}
      <div className="bg-white border border-zinc-200/80 rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('ITEMS')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'ITEMS'
                  ? 'bg-zinc-900 text-white shadow-xs'
                  : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Boxes className="w-4 h-4" />
              <span>جدول الموجودات ({count.items.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('AUDIT')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'AUDIT'
                  ? 'bg-zinc-900 text-white shadow-xs'
                  : 'bg-zinc-100 text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <History className="w-4 h-4" />
              <span>سجل التدقيق والتعديلات ({count.auditLogs?.length || 0})</span>
            </button>
          </div>

          {activeTab === 'ITEMS' && (
            <div className="relative min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="البحث بالمنتج أو الباركود..."
                className="w-full h-9 pr-8 pl-3 text-xs font-bold rounded-xl border border-zinc-200 bg-zinc-50 focus:bg-white focus:outline-none focus:border-[#E6007E]"
              />
            </div>
          )}
        </div>

        {activeTab === 'ITEMS' ? (
          <div className="overflow-x-auto -mx-5 sm:mx-0">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500 font-bold bg-zinc-50/80">
                  <th className="py-3 px-3">المنتج والدرجة</th>
                  <th className="py-3 px-3">الباركود</th>
                  <th className="py-3 px-3 text-center">سعر التكلفة</th>
                  <th className="py-3 px-3 text-center">سعر البيع</th>
                  <th className="py-3 px-3 text-center">صالحة</th>
                  <th className="py-3 px-3 text-center">منتهية</th>
                  <th className="py-3 px-3 text-center">تالفة</th>
                  <th className="py-3 px-3 text-center">قريبة الانتهاء</th>
                  <th className="py-3 px-3 text-center">تاريخ الانتهاء</th>
                  <th className="py-3 px-3 text-center">إجمالي القطع</th>
                  <th className="py-3 px-3 text-center">إجمالي التكلفة</th>
                  <th className="py-3 px-3 text-center">القيمة البيعية</th>
                  <th className="py-3 px-3 text-center">الخسارة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 font-mono">
                {filteredItems.map((it: any) => (
                  <tr key={it.id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="py-3 px-3 font-sans">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-zinc-100 border border-zinc-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {it.imageUrlSnapshot ? (
                            <img src={it.imageUrlSnapshot} alt={it.productNameSnapshot} className="w-full h-full object-cover" />
                          ) : (
                            <Boxes className="w-4 h-4 text-zinc-400" />
                          )}
                        </div>
                        <div>
                          <div className="font-bold text-zinc-900 line-clamp-1">{it.productNameSnapshot}</div>
                          <div className="text-[10px] text-zinc-400 flex items-center gap-1 mt-0.5">
                            {it.variantSnapshot && it.variantSnapshot !== 'قياسي' && (
                              <span className="text-zinc-600 bg-zinc-100 px-1 py-0.2 rounded border border-zinc-200">
                                {it.variantSnapshot}
                              </span>
                            )}
                            <span>{it.categorySnapshot || 'عام'}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-zinc-600 text-[11px] whitespace-nowrap">
                      {it.barcodeSnapshot || '—'}
                    </td>

                    <td className="py-3 px-3 text-center font-bold text-zinc-900 whitespace-nowrap">
                      {it.costPrice.toFixed(3)} د.أ
                    </td>

                    <td className="py-3 px-3 text-center font-bold text-emerald-800 whitespace-nowrap">
                      {it.salePrice.toFixed(3)} د.أ
                    </td>

                    <td className="py-3 px-3 text-center font-black text-emerald-700">
                      {it.validQuantity}
                    </td>

                    <td className="py-3 px-3 text-center font-black text-rose-600">
                      {it.expiredQuantity > 0 ? it.expiredQuantity : '0'}
                    </td>

                    <td className="py-3 px-3 text-center font-black text-amber-600">
                      {it.damagedQuantity > 0 ? it.damagedQuantity : '0'}
                    </td>

                    <td className="py-3 px-3 text-center text-purple-700">
                      {it.nearExpiryQuantity > 0 ? it.nearExpiryQuantity : '0'}
                    </td>

                    <td className="py-3 px-3 text-center text-zinc-500 whitespace-nowrap text-[11px]">
                      {it.expiryDate ? new Date(it.expiryDate).toLocaleDateString('ar-JO') : '—'}
                    </td>

                    <td className="py-3 px-3 text-center font-black text-zinc-900">
                      {it.totalQuantity}
                    </td>

                    <td className="py-3 px-3 text-center font-black text-zinc-900 whitespace-nowrap">
                      {it.totalCost.toFixed(3)} د.أ
                    </td>

                    <td className="py-3 px-3 text-center font-black text-emerald-700 whitespace-nowrap">
                      {it.expectedSalesValue.toFixed(3)} د.أ
                    </td>

                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {it.totalLoss > 0 ? (
                        <span className="text-rose-600 font-black bg-rose-50 px-1.5 py-0.5 rounded text-[11px]">
                          -{it.totalLoss.toFixed(3)}
                        </span>
                      ) : (
                        <span className="text-zinc-400">0.000</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          /* Audit Trail Timeline */
          <div className="space-y-3 py-2">
            {(count.auditLogs || []).length === 0 ? (
              <div className="text-center py-8 text-zinc-400 text-xs">لا توجد سجلات تدقيق مسجلة حتى الآن</div>
            ) : (
              (count.auditLogs || []).map((log: any) => (
                <div key={log.id} className="p-3.5 rounded-2xl border border-zinc-100 bg-zinc-50/50 flex items-start gap-3 text-xs">
                  <div className="w-7 h-7 rounded-lg bg-zinc-200 text-zinc-700 flex items-center justify-center shrink-0 mt-0.5">
                    <History className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-zinc-900">{log.reason || log.action}</span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {new Date(log.createdAt).toLocaleString('ar-JO')}
                      </span>
                    </div>
                    <div className="text-zinc-500 text-[11px]">
                      المستخدم: <span className="font-bold text-zinc-700">{log.performedBy || 'النظام'}</span>
                      <span className="mx-2">•</span>
                      نوع العملية: <span className="font-mono text-zinc-600">{log.action}</span>
                    </div>
                    {log.details && (
                      <div className="text-[10px] font-mono text-zinc-500 bg-white p-2 rounded-lg border border-zinc-200 overflow-x-auto max-h-20">
                        {log.details}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

'use client';

import React, { useState, useEffect } from 'react';
import { X, Printer, Calendar, Download, RefreshCw, FileText } from 'lucide-react';
import { getPartyStatementAction, PartyStatementData } from '@/actions/finance-obligations';
import { filsToDisplay } from '@/lib/money';

interface Props {
  partyId: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function AccountStatementModal({ partyId, isOpen, onClose }: Props) {
  const [statement, setStatement] = useState<PartyStatementData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const defaultFrom = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const defaultTo = new Date().toISOString().split('T')[0];

  const [fromDate, setFromDate] = useState(defaultFrom);
  const [toDate, setToDate] = useState(defaultTo);

  const fetchStatement = async () => {
    if (!partyId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getPartyStatementAction(partyId, fromDate, toDate);
      if (!data) {
        setError('تعذر تحميل بيانات كشف الحساب');
      } else {
        setStatement(data);
      }
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء تحميل الكشف');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && partyId) {
      fetchStatement();
    }
  }, [isOpen, partyId]);

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col text-slate-800" dir="rtl">
        {/* Modal Top Bar (Hidden on print) */}
        <div className="print:hidden flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-pink-100 text-[#E6007E] rounded-xl">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm text-slate-900">كشف حساب مالي تفصيلي</h3>
              <p className="text-[11px] text-slate-500">مراجعة وطباعة وتصدير حركات الذمم والتسديدات</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={loading || !statement}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Date Filter Bar (Hidden on print) */}
        <div className="print:hidden px-5 py-3 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-bold">من تاريخ:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none focus:border-[#E6007E]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-bold">إلى تاريخ:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none focus:border-[#E6007E]"
              />
            </div>
            <button
              type="button"
              onClick={fetchStatement}
              disabled={loading}
              className="px-3 py-1 bg-[#E6007E] text-white rounded-lg font-bold hover:bg-[#c9006e] transition flex items-center gap-1 shadow-2xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث الكشف</span>
            </button>
          </div>

          {statement && (
            <span className="text-[11px] text-slate-500 font-medium">
              عدد الحركات: <strong className="text-slate-900 font-bold">{statement.items.length}</strong>
            </span>
          )}
        </div>

        {/* Statement Content (A4 Printable Layout) */}
        <div className="overflow-y-auto p-6 sm:p-8 space-y-6 print:p-0 print:space-y-4 print:overflow-visible flex-1 bg-[#FBFBFC] print:bg-white">
          {loading ? (
            <div className="py-20 text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-[#E6007E] animate-spin mx-auto" />
              <p className="text-xs font-bold text-slate-500">جارٍ استخراج وتدقيق حركات الحساب...</p>
            </div>
          ) : error ? (
            <div className="py-16 text-center text-rose-600 text-xs font-bold bg-rose-50 rounded-xl border border-rose-200 p-4">
              {error}
            </div>
          ) : statement ? (
            <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-xs print:border-none print:shadow-none print:p-0 space-y-6">
              {/* Official Header */}
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-5">
                <div>
                  <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <span>GHAZAL</span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                      مستحضرات تجميل وعناية
                    </span>
                  </h1>
                  <p className="text-xs font-bold text-[#E6007E] mt-1">
                    كشف حساب مالي ({statement.party.type === 'SUPPLIER' ? 'مورد ومندوب' : statement.party.type === 'DEBTOR' ? 'ذمة لصالح المحل' : 'حساب دائن'})
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    الفترة من <span className="font-bold text-slate-800">{statement.fromDate}</span> إلى <span className="font-bold text-slate-800">{statement.toDate}</span>
                  </p>
                </div>

                <div className="text-start space-y-1 text-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 min-w-[200px]">
                    <span className="text-[10px] text-slate-500 block font-bold">اسم الجهة / المندوب:</span>
                    <span className="font-black text-sm text-slate-900 block">{statement.party.name}</span>
                    {statement.party.companyName && (
                      <span className="text-[11px] text-slate-600 block">{statement.party.companyName}</span>
                    )}
                    {statement.party.phone && (
                      <span className="text-[11px] font-mono text-slate-600 block mt-0.5" dir="ltr">{statement.party.phone}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Summary Metrics Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-[10px] font-bold text-slate-500 block">الرصيد الافتتاحي</span>
                  <span className="font-black text-sm text-slate-900 font-mono mt-0.5 block">
                    {filsToDisplay(statement.openingBalanceFils)} د.أ
                  </span>
                </div>
                <div className="p-3 bg-rose-50/50 border border-rose-200 rounded-xl">
                  <span className="text-[10px] font-bold text-rose-600 block">إجمالي الذمم/المشتريات</span>
                  <span className="font-black text-sm text-rose-700 font-mono mt-0.5 block">
                    +{filsToDisplay(statement.totalPurchasesFils)} د.أ
                  </span>
                </div>
                <div className="p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl">
                  <span className="text-[10px] font-bold text-emerald-600 block">إجمالي التسديدات</span>
                  <span className="font-black text-sm text-emerald-700 font-mono mt-0.5 block">
                    -{filsToDisplay(statement.totalPaymentsFils)} د.أ
                  </span>
                </div>
                <div className="p-3 bg-slate-900 text-white rounded-xl shadow-xs">
                  <span className="text-[10px] font-bold text-slate-300 block">الرصيد النهائي المستحق</span>
                  <span className="font-black text-sm text-amber-400 font-mono mt-0.5 block">
                    {filsToDisplay(statement.closingBalanceFils)} د.أ
                  </span>
                </div>
              </div>

              {/* Transactions Ledger Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <th className="py-2.5 px-3">التاريخ</th>
                      <th className="py-2.5 px-3">المرجع</th>
                      <th className="py-2.5 px-3">البيان والتفاصيل</th>
                      <th className="py-2.5 px-3 text-rose-600">ذمة جديدة (+)</th>
                      <th className="py-2.5 px-3 text-emerald-600">تسديد/قبض (−)</th>
                      <th className="py-2.5 px-3 text-slate-900">الرصيد التراكمي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {/* Opening Balance Row */}
                    <tr className="bg-slate-50/70 font-semibold text-slate-600">
                      <td className="py-2 px-3 font-mono">{statement.fromDate}</td>
                      <td className="py-2 px-3 text-[11px]">OPN</td>
                      <td className="py-2 px-3">رصيد ما قبل الفترة</td>
                      <td className="py-2 px-3 font-mono text-slate-400">—</td>
                      <td className="py-2 px-3 font-mono text-slate-400">—</td>
                      <td className="py-2 px-3 font-mono font-bold text-slate-900">
                        {filsToDisplay(statement.openingBalanceFils)} د.أ
                      </td>
                    </tr>

                    {statement.items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400 text-xs font-bold">
                          لا توجد حركات مسجلة خلال الفترة الزمنية المحددة.
                        </td>
                      </tr>
                    ) : (
                      statement.items.map((it, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/50 transition">
                          <td className="py-2 px-3 font-mono text-slate-600">{it.date}</td>
                          <td className="py-2 px-3 font-mono text-[10px] text-slate-500 font-bold">
                            {it.reference}
                          </td>
                          <td className="py-2 px-3 text-slate-800">
                            <span>{it.description}</span>
                            {it.paymentSource && (
                              <span className="mr-1.5 text-[9px] px-1.5 py-0.5 rounded-sm bg-slate-100 text-slate-600">
                                {it.paymentSource === 'CASHIER_DRAWER' ? 'نقدي من الصندوق' : it.paymentSource === 'BANK_TRANSFER' ? 'تحويل بنكي' : 'مال شخصي'}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-rose-600">
                            {it.debitFils > 0 ? `+${filsToDisplay(it.debitFils)}` : '—'}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-emerald-600">
                            {it.creditFils > 0 ? `-${filsToDisplay(it.creditFils)}` : '—'}
                          </td>
                          <td className="py-2 px-3 font-mono font-black text-slate-900">
                            {filsToDisplay(it.runningBalanceFils)} د.أ
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-black text-slate-900 border-t-2 border-slate-300">
                      <td colSpan={3} className="py-2.5 px-3 text-left">الإجمالي الختامي:</td>
                      <td className="py-2.5 px-3 font-mono text-rose-700">+{filsToDisplay(statement.totalPurchasesFils)}</td>
                      <td className="py-2.5 px-3 font-mono text-emerald-700">-{filsToDisplay(statement.totalPaymentsFils)}</td>
                      <td className="py-2.5 px-3 font-mono text-amber-700 bg-amber-50/50">
                        {filsToDisplay(statement.closingBalanceFils)} د.أ
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Official Signature Blocks */}
              <div className="pt-8 border-t border-slate-300 flex items-center justify-between text-xs px-6 text-slate-700">
                <div className="space-y-6 text-center">
                  <p className="font-bold">اعتماد وتوقيع إدارة GHAZAL:</p>
                  <p className="text-slate-400 font-mono tracking-widest">....................................</p>
                </div>
                <div className="space-y-6 text-center">
                  <p className="font-bold">توقيع المستلم / المورد:</p>
                  <p className="text-slate-400 font-mono tracking-widest">....................................</p>
                </div>
              </div>

              {/* Footer Note */}
              <div className="text-center text-[10px] text-slate-400 pt-3 border-t border-slate-100">
                GHAZAL Cosmetics & Perfumes • كشف حساب مالي صادر إلكترونياً • تاريخ الطباعة: {new Date().toLocaleDateString('ar-JO')}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

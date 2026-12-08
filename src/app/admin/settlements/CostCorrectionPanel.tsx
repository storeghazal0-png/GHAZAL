'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { updateVariantCostAction, VariantCostRow } from '@/actions/admin-accounting';
import { jodToFils } from '@/lib/money';

const jod = (fils: number) => (fils / 1000).toFixed(3);

/** Admin tool: set a product's real cost and apply it to every past sale of it. */
export default function CostCorrectionPanel({ rows }: { rows: VariantCostRow[] }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // The product form fills an empty cost with 55% of the price, so that value is suspect.
  const isSuspect = (r: VariantCostRow) => r.costFils <= 0 || r.costFils === Math.round(r.priceFils * 0.55);

  const q = search.trim().toLowerCase();
  const visible = rows.filter((r) => {
    if (onlyProblems && !(r.soldQuantity > 0 && (isSuspect(r) || r.mismatchedQuantity > 0))) return false;
    return !q || r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q);
  });

  const apply = async (row: VariantCostRow) => {
    const text = drafts[row.variantId] ?? (row.costFils > 0 ? jod(row.costFils) : '');
    let costFils = 0;
    try {
      costFils = jodToFils(text);
    } catch {}
    if (!(costFils > 0)) {
      setMessage({ ok: false, text: 'أدخل سعر تكلفة صحيحاً أكبر من صفر' });
      return;
    }
    const confirmed = window.confirm(
      `سيتم اعتماد التكلفة ${jod(costFils)} د.أ للصنف "${row.name}" وتعديلها في ${row.soldQuantity} قطعة مباعة سابقاً.\nسعر البيع لن يتغير. متابعة؟`
    );
    if (!confirmed) return;

    setBusyId(row.variantId);
    setMessage(null);
    try {
      const res = await updateVariantCostAction({ variantId: row.variantId, costFils });
      if (res.success) {
        setMessage({ ok: true, text: `تم تعديل تكلفة "${row.name}" في ${res.saleLines} سطر كاشير و${res.orderLines} سطر متجر` });
        router.refresh();
      } else {
        setMessage({ ok: false, text: res.error });
      }
    } catch {
      setMessage({ ok: false, text: 'تعذر الاتصال بالخادم' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="print:hidden bg-white p-5 rounded-3xl border border-slate-200 space-y-3 text-xs" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="font-black text-sm text-slate-900">تعديل تكلفة الأصناف بأثر رجعي</h4>
          <p className="text-slate-500">التكلفة الجديدة تُطبَّق على المبيعات السابقة والقادمة، وسعر البيع لا يتغير.</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 font-bold text-slate-600">
            <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
            التي تحتاج مراجعة فقط
          </label>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو الباركود"
            className="px-3 py-2 border border-slate-200 rounded-xl w-52"
          />
        </div>
      </div>

      {message && (
        <div role="status" className={`p-2.5 rounded-xl font-bold ${message.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'}`}>
          {message.text}
        </div>
      )}

      <div className="overflow-auto max-h-96 border border-slate-200 rounded-2xl">
        <table className="w-full min-w-[640px] text-right">
          <thead className="bg-slate-50 text-slate-600 font-bold sticky top-0">
            <tr>
              <th className="p-3">الصنف</th>
              <th className="p-3 text-center">المباع</th>
              <th className="p-3 text-center">سعر البيع</th>
              <th className="p-3 text-center">التكلفة (د.أ)</th>
              <th className="p-3 text-center">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.slice(0, 100).map((row) => (
              <tr key={row.variantId}>
                <td className="p-3">
                  <span className="font-bold text-slate-900 block">{row.name}</span>
                  <span className="text-slate-400">{[row.detail, row.sku].filter(Boolean).join(' · ')}</span>
                  {isSuspect(row) && <span className="block text-amber-700 font-bold">التكلفة غير مدخلة أو تقديرية</span>}
                </td>
                <td className="p-3 text-center font-mono">{row.soldQuantity}</td>
                <td className="p-3 text-center font-mono">{jod(row.priceFils)}</td>
                <td className="p-3 text-center">
                  <input
                    type="number"
                    min="0"
                    step="0.001"
                    inputMode="decimal"
                    aria-label={`تكلفة ${row.name}`}
                    value={drafts[row.variantId] ?? (row.costFils > 0 ? jod(row.costFils) : '')}
                    onChange={(e) => setDrafts((d) => ({ ...d, [row.variantId]: e.target.value }))}
                    className="w-28 px-2 py-1.5 border border-slate-200 rounded-lg text-center font-mono"
                  />
                </td>
                <td className="p-3 text-center">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => apply(row)}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {busyId === row.variantId ? 'جارٍ الحفظ…' : 'تطبيق'}
                  </button>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400 font-bold">لا توجد أصناف مطابقة</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {visible.length > 100 && <p className="text-slate-400">يظهر أول 100 صنف، استخدم البحث للوصول للباقي.</p>}
    </div>
  );
}

'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw, AlertTriangle, ShieldCheck, X, Loader2, CheckCircle2 } from 'lucide-react';
import { resetAllAccountsAction } from '@/actions/accounting-reset';
import type { AccountingResetResult } from '@/lib/accounting-reset';
import { clearLocalPOSLedger } from '@/lib/pos-offline-db';

const CONFIRMATION_PHRASE = 'تصفير الحسابات';

interface ResetAccountsButtonProps {
  label?: string;
  className?: string;
  onResetSuccess?: (result: AccountingResetResult) => void;
}

export function ResetAccountsButton({
  label = 'تصفير السجل والحسابات',
  className,
  onResetSuccess,
}: ResetAccountsButtonProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isPhraseMatch = confirmInput.trim() === CONFIRMATION_PHRASE;

  const openModal = () => {
    setConfirmInput('');
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsOpen(true);
  };

  const closeModal = () => {
    if (isPending) return;
    setIsOpen(false);
  };

  const handleConfirmReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhraseMatch || isPending) return;
    setErrorMsg(null);

    startTransition(async () => {
      try {
        const res = await resetAllAccountsAction(confirmInput);
        if (!res.success) {
          setErrorMsg(res.message || 'تعذر تنفيذ عملية التصفير');
          return;
        }

        await clearLocalPOSLedger();
        setSuccessMsg(res.message);
        onResetSuccess?.(res);
        router.refresh();
      } catch (err: any) {
        setErrorMsg(err?.message || 'حدث خطأ غير متوقع أثناء تصفير الحسابات');
      }
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className={
          className ||
          'bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl flex items-center gap-2 transition-all shadow-sm cursor-pointer'
        }
        title="تصفير السجل المالي والطلبات والفواتير والبدء من جديد مع الحفاظ على المنتجات"
      >
        <RotateCcw className="w-4 h-4" />
        <span>{label}</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-accounts-modal-title"
        >
          <div className="bg-white rounded-3xl border border-zinc-200 shadow-2xl max-w-lg w-full overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 bg-rose-50 border-b border-rose-100">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-rose-600 text-white">
                  <AlertTriangle className="w-5 h-5" />
                </span>
                <div>
                  <h2 id="reset-accounts-modal-title" className="text-base font-black text-rose-950">
                    تصفير السجلات والحسابات (البدء من اليوم)
                  </h2>
                  <p className="text-[11px] font-medium text-rose-700">
                    إجراء نهائي لا يمكن التراجع عنه
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={isPending}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-800 hover:bg-rose-100/70 transition cursor-pointer disabled:opacity-40"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              {successMsg ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed font-bold">{successMsg}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-extrabold cursor-pointer transition"
                  >
                    إغلاق ومتابعة العمل
                  </button>
                </div>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200/80 space-y-1.5">
                      <div className="font-black text-rose-900">سيتم حذفه وتصفيره:</div>
                      <ul className="text-rose-800 space-y-1 list-disc list-inside text-[11px] font-medium">
                        <li>الطلبات ومبيعات الكاشير والمرتجعات</li>
                        <li>الفواتير (ويعود الترقيم ليبدأ من 1000)</li>
                        <li>الذمم والموردون والدفعات والمصاريف</li>
                        <li>دفعات التوصيل والورديات وحركات الصندوق</li>
                        <li>حركات المخزون وسجلات الجرد والتدقيق</li>
                      </ul>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-1.5">
                      <div className="font-black text-emerald-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        <span>سيبقى محفوظاً 100%:</span>
                      </div>
                      <ul className="text-emerald-800 space-y-1 list-disc list-inside text-[11px] font-medium">
                        <li>جميع المنتجات والمتغيرات والأسعار</li>
                        <li>صور المنتجات والأقسام والماركات</li>
                        <li>الموظفون والأدوار والصلاحيات</li>
                        <li>مناطق الشحن وشركات التوصيل</li>
                        <li>إعدادات المتجر والطباعة والبانر</li>
                      </ul>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reset-confirm-phrase"
                      className="block text-xs font-bold text-zinc-700 mb-1.5"
                    >
                      للتأكيد، اكتب عبارة{' '}
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-black">
                        {CONFIRMATION_PHRASE}
                      </span>{' '}
                      في الحقل التالي:
                    </label>
                    <input
                      id="reset-confirm-phrase"
                      type="text"
                      value={confirmInput}
                      onChange={(e) => setConfirmInput(e.target.value)}
                      placeholder={CONFIRMATION_PHRASE}
                      disabled={isPending}
                      autoFocus
                      className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-300 text-sm font-bold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
                    />
                  </div>

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      {errorMsg}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={closeModal}
                      disabled={isPending}
                      className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer disabled:opacity-50"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      disabled={!isPhraseMatch || isPending}
                      className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-zinc-300 disabled:cursor-not-allowed text-white text-xs font-extrabold flex items-center gap-2 transition cursor-pointer"
                    >
                      {isPending ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>جاري تصفير الحسابات...</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-4 h-4" />
                          <span>تأكيد تصفير السجل والحسابات</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

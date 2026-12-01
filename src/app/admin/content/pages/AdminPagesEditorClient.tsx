'use client';

import React, { useState, useTransition } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Plus,
  Save,
  Trash2,
  ArrowUp,
  ArrowDown,
  Truck,
  RefreshCw,
  Phone,
  Sparkles,
  ShieldCheck,
  FileText,
} from 'lucide-react';

export interface PageTextData {
  titleAr: string;
  titleEn: string;
  introAr: string;
  introEn: string;
  contentAr: string;
  contentEn: string;
}

export interface FaqItem {
  category: string;
  qAr: string;
  qEn: string;
  aAr: string;
  aEn: string;
}

export interface ContactInfoData {
  addressAr: string;
  addressEn: string;
  hoursAr: string;
  hoursEn: string;
  phone: string;
}

interface AdminPagesEditorClientProps {
  initialData: {
    shipping: PageTextData;
    returns: PageTextData;
    about: PageTextData;
    privacy: PageTextData;
    terms: PageTextData;
    faq: FaqItem[];
    contact: ContactInfoData;
  };
  saveAction: (formData: FormData) => Promise<{ success: boolean; error?: string }>;
}

export function AdminPagesEditorClient({ initialData, saveAction }: AdminPagesEditorClientProps) {
  const [shipping, setShipping] = useState<PageTextData>(initialData.shipping);
  const [returnsPolicy, setReturnsPolicy] = useState<PageTextData>(initialData.returns);
  const [about, setAbout] = useState<PageTextData>(initialData.about);
  const [privacy, setPrivacy] = useState<PageTextData>(initialData.privacy);
  const [terms, setTerms] = useState<PageTextData>(initialData.terms);
  const [faqList, setFaqList] = useState<FaqItem[]>(initialData.faq);
  const [contact, setContact] = useState<ContactInfoData>(initialData.contact);

  const [isPending, startTransition] = useTransition();
  const [savedSection, setSavedSection] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submitSection = (key: string, fields: Record<string, string>) => {
    setErrorMsg(null);
    setSavedSection(null);
    const fd = new FormData();
    fd.set('cmsKey', key);
    for (const [k, v] of Object.entries(fields)) {
      fd.set(k, v);
    }
    startTransition(async () => {
      try {
        const res = await saveAction(fd);
        if (res.success) {
          setSavedSection(key);
          setTimeout(() => setSavedSection(null), 3500);
        } else {
          setErrorMsg(res.error || 'تعذر الحفظ في قاعدة البيانات');
        }
      } catch (err: any) {
        setErrorMsg(err?.message || 'حدث خطأ أثناء الحفظ');
      }
    });
  };

  const renderPageCard = (
    cmsKey: string,
    title: string,
    publicPath: string,
    Icon: any,
    state: PageTextData,
    setState: React.Dispatch<React.SetStateAction<PageTextData>>
  ) => (
    <section key={cmsKey} className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-xs space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3 border-b border-zinc-100 pb-3">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-pink-50 text-[#E6007E]">
            <Icon className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-base font-extrabold text-zinc-900">{title}</h3>
            <a
              href={publicPath}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-[#E6007E] hover:underline inline-flex items-center gap-1 font-mono"
              dir="ltr"
            >
              <span>{publicPath}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {savedSection === cmsKey && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl">
              <CheckCircle2 className="w-3.5 h-3.5" />
              تم الحفظ
            </span>
          )}
          <button
            type="button"
            disabled={isPending}
            onClick={() => submitSection(cmsKey, { ...state })}
            className="bg-zinc-900 hover:bg-black text-white px-5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ ({title})</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block font-bold text-zinc-700 mb-1">العنوان بالعربية</label>
          <input
            type="text"
            value={state.titleAr}
            onChange={(e) => setState(s => ({ ...s, titleAr: e.target.value }))}
            className="w-full border border-zinc-300 rounded-xl px-3 py-2 outline-none focus:border-[#E6007E]"
          />
        </div>
        <div>
          <label className="block font-bold text-zinc-700 mb-1">العنوان بالإنجليزية</label>
          <input
            type="text"
            value={state.titleEn}
            onChange={(e) => setState(s => ({ ...s, titleEn: e.target.value }))}
            dir="ltr"
            className="w-full border border-zinc-300 rounded-xl px-3 py-2 outline-none focus:border-[#E6007E]"
          />
        </div>
        <div>
          <label className="block font-bold text-zinc-700 mb-1">المقدمة المختصرة بالعربية</label>
          <textarea
            rows={3}
            value={state.introAr}
            onChange={(e) => setState(s => ({ ...s, introAr: e.target.value }))}
            className="w-full border border-zinc-300 rounded-xl px-3 py-2 outline-none focus:border-[#E6007E]"
          />
        </div>
        <div>
          <label className="block font-bold text-zinc-700 mb-1">المقدمة المختصرة بالإنجليزية</label>
          <textarea
            rows={3}
            value={state.introEn}
            onChange={(e) => setState(s => ({ ...s, introEn: e.target.value }))}
            dir="ltr"
            className="w-full border border-zinc-300 rounded-xl px-3 py-2 outline-none focus:border-[#E6007E]"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block font-bold text-zinc-700 mb-1">المحتوى الكامل بالعربية</label>
          <textarea
            rows={5}
            value={state.contentAr}
            onChange={(e) => setState(s => ({ ...s, contentAr: e.target.value }))}
            className="w-full border border-zinc-300 rounded-xl px-3 py-2 outline-none focus:border-[#E6007E]"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block font-bold text-zinc-700 mb-1">المحتوى الكامل بالإنجليزية</label>
          <textarea
            rows={4}
            value={state.contentEn}
            onChange={(e) => setState(s => ({ ...s, contentEn: e.target.value }))}
            dir="ltr"
            className="w-full border border-zinc-300 rounded-xl px-3 py-2 outline-none focus:border-[#E6007E]"
          />
        </div>
      </div>
    </section>
  );

  return (
    <div className="max-w-5xl space-y-10">
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
          ⚠️ {errorMsg}
        </div>
      )}

      {/* SECTION 1: CUSTOMER SERVICE */}
      <div className="space-y-6">
        <div className="flex items-center gap-2 border-b-2 border-[#E6007E]/30 pb-2">
          <span className="w-2.5 h-6 rounded-full bg-[#E6007E]" />
          <h2 className="text-xl font-black text-zinc-900">خدمة العملاء</h2>
        </div>

        {renderPageCard('shipping_policy', 'معلومات التوصيل والشحن', '/ar/shipping', Truck, shipping, setShipping)}
        {renderPageCard('returns_policy', 'سياسة الاستبدال والاسترجاع', '/ar/returns', RefreshCw, returnsPolicy, setReturnsPolicy)}

        {/* FAQ Visual Editor */}
        <section className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-xs space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-3 border-b border-zinc-100 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-pink-50 text-[#E6007E]">
                <HelpCircle className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-zinc-900">الأسئلة الشائعة ({faqList.length} أسئلة)</h3>
                <a
                  href="/ar/faq"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#E6007E] hover:underline inline-flex items-center gap-1 font-mono"
                  dir="ltr"
                >
                  <span>/ar/faq</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {savedSection === 'faq_content' && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  تم الحفظ
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  setFaqList(prev => [
                    ...prev,
                    { category: 'عام', qAr: '', qEn: '', aAr: '', aEn: '' }
                  ])
                }
                className="bg-pink-50 hover:bg-pink-100 text-[#E6007E] border border-pink-200 px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة سؤال جديد</span>
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => submitSection('faq_content', { faqJson: JSON.stringify(faqList) })}
                className="bg-zinc-900 hover:bg-black text-white px-5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ الأسئلة الشائعة</span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {faqList.map((item, idx) => (
              <div key={idx} className="p-4 rounded-xl border border-zinc-200 bg-zinc-50/70 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-zinc-700">سؤال #{idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        const copy = [...faqList];
                        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                        setFaqList(copy);
                      }}
                      className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                      title="تحريك للأعلى"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === faqList.length - 1}
                      onClick={() => {
                        const copy = [...faqList];
                        [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                        setFaqList(copy);
                      }}
                      className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                      title="تحريك للأسفل"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFaqList(prev => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                      title="حذف السؤال"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">التصنيف</label>
                    <input
                      type="text"
                      value={item.category || ''}
                      onChange={(e) => setFaqList(prev => prev.map((f, i) => i === idx ? { ...f, category: e.target.value } : f))}
                      className="w-full border border-zinc-300 rounded-lg px-2.5 py-1.5 bg-white"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-bold text-zinc-600 mb-1">السؤال (عربي)</label>
                    <input
                      type="text"
                      value={item.qAr || ''}
                      onChange={(e) => setFaqList(prev => prev.map((f, i) => i === idx ? { ...f, qAr: e.target.value } : f))}
                      className="w-full border border-zinc-300 rounded-lg px-2.5 py-1.5 bg-white font-bold"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block font-bold text-zinc-600 mb-1">الإجابة (عربي)</label>
                    <textarea
                      rows={2}
                      value={item.aAr || ''}
                      onChange={(e) => setFaqList(prev => prev.map((f, i) => i === idx ? { ...f, aAr: e.target.value } : f))}
                      className="w-full border border-zinc-300 rounded-lg px-2.5 py-1.5 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-zinc-600 mb-1">Question (English)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={item.qEn || ''}
                      onChange={(e) => setFaqList(prev => prev.map((f, i) => i === idx ? { ...f, qEn: e.target.value } : f))}
                      className="w-full border border-zinc-300 rounded-lg px-2.5 py-1.5 bg-white"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-bold text-zinc-600 mb-1">Answer (English)</label>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={item.aEn || ''}
                      onChange={(e) => setFaqList(prev => prev.map((f, i) => i === idx ? { ...f, aEn: e.target.value } : f))}
                      className="w-full border border-zinc-300 rounded-lg px-2.5 py-1.5 bg-white"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Contact Us (store_location_info) */}
        <section className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-xs space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-3 border-b border-zinc-100 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-pink-50 text-[#E6007E]">
                <Phone className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-zinc-900">تواصل معنا وساعات الدوام</h3>
                <a
                  href="/ar/contact"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#E6007E] hover:underline inline-flex items-center gap-1 font-mono"
                  dir="ltr"
                >
                  <span>/ar/contact</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {savedSection === 'store_location_info' && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  تم الحفظ
                </span>
              )}
              <button
                type="button"
                disabled={isPending}
                onClick={() => submitSection('store_location_info', { ...contact })}
                className="bg-zinc-900 hover:bg-black text-white px-5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ (تواصل معنا)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-zinc-700 mb-1">العنوان بالعربية</label>
              <input
                type="text"
                value={contact.addressAr}
                onChange={(e) => setContact(c => ({ ...c, addressAr: e.target.value }))}
                className="w-full border border-zinc-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-zinc-700 mb-1">العنوان بالإنجليزية</label>
              <input
                type="text"
                dir="ltr"
                value={contact.addressEn}
                onChange={(e) => setContact(c => ({ ...c, addressEn: e.target.value }))}
                className="w-full border border-zinc-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-zinc-700 mb-1">ساعات الدوام بالعربية</label>
              <input
                type="text"
                value={contact.hoursAr}
                onChange={(e) => setContact(c => ({ ...c, hoursAr: e.target.value }))}
                className="w-full border border-zinc-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-zinc-700 mb-1">ساعات الدوام بالإنجليزية</label>
              <input
                type="text"
                dir="ltr"
                value={contact.hoursEn}
                onChange={(e) => setContact(c => ({ ...c, hoursEn: e.target.value }))}
                className="w-full border border-zinc-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-zinc-700 mb-1">رقم الهاتف الرسمي</label>
              <input
                type="text"
                dir="ltr"
                value={contact.phone}
                onChange={(e) => setContact(c => ({ ...c, phone: e.target.value }))}
                className="w-full border border-zinc-300 rounded-xl px-3 py-2"
              />
            </div>
          </div>
        </section>
      </div>

      {/* SECTION 2: ABOUT GHAZAL */}
      <div className="space-y-6">
        <div className="flex items-center gap-2 border-b-2 border-[#E6007E]/30 pb-2">
          <span className="w-2.5 h-6 rounded-full bg-[#E6007E]" />
          <h2 className="text-xl font-black text-zinc-900">عن غزل</h2>
        </div>

        {renderPageCard('brand_story', 'عن غزل', '/ar/about', Sparkles, about, setAbout)}
        {renderPageCard('privacy_policy', 'سياسة الخصوصية', '/ar/privacy', ShieldCheck, privacy, setPrivacy)}
        {renderPageCard('terms_of_service', 'الشروط والأحكام', '/ar/terms', FileText, terms, setTerms)}
      </div>
    </div>
  );
}

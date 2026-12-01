import React from 'react';
import { requireAuth, requirePermission } from '@/lib/dal';
import { getCMSContent, updateCMSContent } from '@/lib/cms';
import { AdminSidebar } from '@/components/AdminSidebar';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminContentPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const session = await requireAuth();
  const params = await searchParams;
  const saved = params?.saved === '1';

  const announcement = await getCMSContent(
    'announcement_bar',
    {
      textAr: 'محل غزل للمكياج والتجميل — عين الباشا | توصيل فوري لكافة أنحاء المملكة | عروض حصرية وهدايا مع كل طلب',
      textEn: 'Ghazal Cosmetics & Beauty — Ain Al-Basha | Fast Delivery Across Jordan | Special Offers & Gifts'
    },
    { bypassCache: true }
  );

  const hero = await getCMSContent(
    'homepage_content',
    {
      heroTitleAr: 'غزل للمكياج والتجميل — عنوان الأناقة والجاذبية',
      heroTitleEn: 'Ghazal Cosmetics — Where Elegance & Beauty Begin',
      heroDescAr: 'وجهتكِ الأولى في عين الباشا لأحدث صيحات المكياج الأصلي 100%، مستحضرات العناية الفائقة بالبشرة والشعر، وأرقى العطور العالمية بأسعار منافسة.',
      heroDescEn: 'Your premier beauty store in Ain Al-Basha for authentic makeup, advanced skincare & haircare, and signature perfumes at the best prices.'
    },
    { bypassCache: true }
  );

  const socialLinks = await getCMSContent(
    'social_links',
    {
      instagram: 'https://instagram.com/ghazal_beauty_jo',
      whatsapp: 'https://wa.me/962776299243',
      facebook: 'https://facebook.com/ghazal.makeup.jo'
    },
    { bypassCache: true }
  );

  const storeLocationInfo = await getCMSContent(
    'store_location_info',
    {
      addressAr: 'المملكة الأردنية الهاشمية — عين الباشا - شارع القدس',
      addressEn: 'Hashemite Kingdom of Jordan — Ain Al-Basha - Al-Quds Street',
      hoursAr: 'يومياً: 11:30 صباحاً – 12:30 بعد منتصف الليل',
      hoursEn: 'Daily: 11:30 AM – 12:30 AM',
      phone: '+962776299243'
    },
    { bypassCache: true }
  );

  async function handleSaveCMS(formData: FormData) {
    'use server';
    await requirePermission('manage:settings');
    const textAr = String(formData.get('textAr') || '').trim();
    const textEn = String(formData.get('textEn') || '').trim();
    const heroTitleAr = String(formData.get('heroTitleAr') || '').trim();
    const heroTitleEn = String(formData.get('heroTitleEn') || '').trim();
    const heroDescAr = String(formData.get('heroDescAr') || '').trim();
    const heroDescEn = String(formData.get('heroDescEn') || '').trim();
    const instagram = String(formData.get('instagram') || '').trim();
    const whatsapp = String(formData.get('whatsapp') || '').trim();
    const facebook = String(formData.get('facebook') || '').trim();
    const addressAr = String(formData.get('addressAr') || '').trim();
    const addressEn = String(formData.get('addressEn') || '').trim();
    const hoursAr = String(formData.get('hoursAr') || '').trim();
    const hoursEn = String(formData.get('hoursEn') || '').trim();
    const phone = String(formData.get('phone') || '').trim();

    await Promise.all([
      updateCMSContent('announcement_bar', { textAr, textEn }),
      updateCMSContent('homepage_content', { heroTitleAr, heroTitleEn, heroDescAr, heroDescEn }),
      updateCMSContent('social_links', { instagram, whatsapp, facebook }),
      updateCMSContent('store_location_info', { addressAr, addressEn, hoursAr, hoursEn, phone }),
      prisma.storeLocationSettings.updateMany({
        where: { id: 'default' },
        data: {
          ...(addressAr ? { addressAr } : {}),
          ...(addressEn ? { addressEn } : {}),
          ...(hoursEn || hoursAr ? { openingHours: hoursEn || hoursAr } : {}),
          ...(phone ? { phone } : {}),
        },
      }).catch(() => {}),
    ]);

    revalidatePath('/', 'layout');
    revalidatePath('/[locale]', 'layout');
    revalidatePath('/[locale]/contact', 'page');
    revalidatePath('/admin/content');
    revalidatePath('/admin/content/pages');
    revalidatePath('/admin/content/homepage');
    redirect('/admin/content?saved=1');
  }

  return (
    <div className="flex flex-col md:flex-row h-screen bg-[var(--color-ivory-100)] overflow-hidden" dir="rtl">
      <AdminSidebar employeeName={session.employee.name} roleName={session?.employee?.role?.name || "ADMIN"} />

      <main className="flex-1 overflow-y-auto p-6 md:p-8 font-sans w-full max-w-full">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-8 border-b border-[var(--color-ivory-200)] pb-4">
          <div>
            <h1 className="text-3xl font-bold font-heading text-[var(--color-charcoal-900)]">
              إدارة المحتوى والموقع (CMS)
            </h1>
            <p className="text-zinc-650 mt-1">تحديث النصوص الرئيسية، شريط الإعلانات، ساعات الدوام، وبيانات التواصل مباشرة من قاعدة البيانات</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link 
              href="/admin/content/homepage" 
              className="bg-[var(--color-charcoal-800)] hover:bg-[var(--color-charcoal-700)] text-white px-5 py-2.5 rounded-xl font-bold text-xs transition-colors inline-flex items-center gap-2"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
              إدارة شريط الإعلانات والهيرو
            </Link>
            <Link 
              href="/admin/content/pages" 
              className="bg-[#E6007E] hover:bg-[#c4006b] text-white px-5 py-2.5 rounded-xl font-bold text-xs transition-colors inline-flex items-center gap-2"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
              تعديل صفحات خدمة العملاء وعن غزل (Pages)
            </Link>
          </div>
        </div>

        {saved && (
          <div className="max-w-4xl mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold">
            ✅ تم حفظ كافة تعديلات المحتوى في قاعدة البيانات وتحديث الموقع فوراً.
          </div>
        )}

        <form action={handleSaveCMS} className="max-w-4xl bg-white p-6 md:p-8 rounded-2xl border border-[var(--color-ivory-200)] shadow-sm space-y-8">
          {/* Announcement Bar */}
          <div>
            <h2 className="text-lg font-bold text-[var(--color-charcoal-900)] border-b pb-2 mb-4">شريط الإعلانات العلوي</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">الإعلان باللغة العربية</label>
                <input 
                  type="text" 
                  name="textAr"
                  defaultValue={announcement.textAr}
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">الإعلان باللغة الإنجليزية</label>
                <input 
                  type="text" 
                  name="textEn"
                  defaultValue={announcement.textEn}
                  dir="ltr"
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                />
              </div>
            </div>
          </div>

          {/* Hero Section */}
          <div>
            <h2 className="text-lg font-bold text-[var(--color-charcoal-900)] border-b pb-2 mb-4">قسم الواجهة الرئيسي (Hero)</h2>
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">العنوان بالعربية</label>
                  <input 
                    type="text" 
                    name="heroTitleAr"
                    defaultValue={hero.heroTitleAr}
                    className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">العنوان بالإنجليزية</label>
                  <input 
                    type="text" 
                    name="heroTitleEn"
                    defaultValue={hero.heroTitleEn}
                    dir="ltr"
                    className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">الوصف بالعربية</label>
                  <textarea 
                    name="heroDescAr"
                    rows={3}
                    defaultValue={hero.heroDescAr}
                    className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">الوصف بالإنجليزية</label>
                  <textarea 
                    name="heroDescEn"
                    rows={3}
                    defaultValue={hero.heroDescEn}
                    dir="ltr"
                    className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Store Hours & Contact Info */}
          <div>
            <h2 className="text-lg font-bold text-[var(--color-charcoal-900)] border-b pb-2 mb-4">ساعات الدوام وبيانات المعرض</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">العنوان بالعربية</label>
                <input
                  type="text"
                  name="addressAr"
                  defaultValue={storeLocationInfo.addressAr}
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">العنوان بالإنجليزية</label>
                <input
                  type="text"
                  name="addressEn"
                  defaultValue={storeLocationInfo.addressEn}
                  dir="ltr"
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">ساعات الدوام بالعربية</label>
                <input
                  type="text"
                  name="hoursAr"
                  defaultValue={storeLocationInfo.hoursAr}
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">ساعات الدوام بالإنجليزية</label>
                <input
                  type="text"
                  name="hoursEn"
                  defaultValue={storeLocationInfo.hoursEn}
                  dir="ltr"
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">رقم الهاتف الرسمي</label>
                <input
                  type="text"
                  name="phone"
                  defaultValue={storeLocationInfo.phone}
                  dir="ltr"
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#E6007E]"
                />
              </div>
            </div>
          </div>

          {/* Social Links Section */}
          <div>
            <h2 className="text-lg font-bold text-[var(--color-charcoal-900)] border-b pb-2 mb-4">روابط التواصل الاجتماعي (تظهر في الفوتر وصفحة تواصل معنا)</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <label className="block text-sm font-bold text-zinc-700 mb-2">انستقرام (Instagram)</label>
                <input
                  type="url"
                  name="instagram"
                  defaultValue={socialLinks.instagram}
                  placeholder="https://instagram.com/..."
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#E6007E]"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-zinc-700 mb-2">واتساب (WhatsApp)</label>
                <input
                  type="text"
                  name="whatsapp"
                  defaultValue={socialLinks.whatsapp}
                  placeholder="https://wa.me/..."
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#E6007E]"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-zinc-700 mb-2">فيسبوك (Facebook)</label>
                <input
                  type="url"
                  name="facebook"
                  defaultValue={socialLinks.facebook}
                  placeholder="https://facebook.com/..."
                  className="w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-[#E6007E]"
                  dir="ltr"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t">
            <button
              type="submit"
              className="bg-[var(--color-charcoal-900)] hover:bg-[var(--color-charcoal-800)] text-white px-8 py-3 rounded-xl font-bold text-sm transition-colors cursor-pointer"
            >
              حفظ كافة التعديلات في قاعدة البيانات
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}

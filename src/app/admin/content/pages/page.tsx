import React from 'react';
import { requireAuth, requirePermission } from '@/lib/dal';
import { getCMSContent, updateCMSContent } from '@/lib/cms';
import { AdminSidebar } from '@/components/AdminSidebar';
import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { AdminPagesEditorClient, PageTextData, FaqItem } from './AdminPagesEditorClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function normalizePageData(raw: any, defaults: PageTextData): PageTextData {
  return {
    titleAr: String(raw?.titleAr ?? defaults.titleAr ?? ''),
    titleEn: String(raw?.titleEn ?? defaults.titleEn ?? ''),
    introAr: String(raw?.introAr ?? raw?.contentAr ?? defaults.introAr ?? ''),
    introEn: String(raw?.introEn ?? raw?.contentEn ?? defaults.introEn ?? ''),
    contentAr: String(raw?.contentAr ?? raw?.introAr ?? defaults.contentAr ?? ''),
    contentEn: String(raw?.contentEn ?? raw?.introEn ?? defaults.contentEn ?? ''),
  };
}

export default async function AdminPagesCMS() {
  const session = await requireAuth();

  const [aboutRaw, privacyRaw, termsRaw, returnsRaw, shippingRaw, faqRaw, contactRaw] = await Promise.all([
    getCMSContent('brand_story', {
      titleAr: 'عن محل غزل للمكياج والتجميل',
      titleEn: 'About Ghazal Cosmetics & Beauty',
      introAr: 'وجهتكِ الأولى في عين الباشا - شارع القدس للحصول على أفضل ماركات المكياج والعناية والعطور.',
      introEn: 'Your premier beauty destination in Ain Al-Basha - Al-Quds Street & Jordan for quality makeup and skincare.',
      contentAr: 'تأسس محل غزل للمكياج في عين الباشا - شارع القدس ليكون أكثر من مجرد متجر تجميل؛ بل مساحة تلهم كل سيدة وفتاة لاكتشاف جمالها الحقيقي والتعبير عن أنوثتها وثقتها بنفسها.',
      contentEn: 'Welcome to Ghazal Cosmetics & Beauty Store in Ain Al-Basha — your premier destination for genuine cosmetics, advanced skincare, luxury haircare, and signature fragrances.'
    }, { bypassCache: true }),
    getCMSContent('privacy_policy', {
      titleAr: 'سياسة الخصوصية وحماية البيانات',
      titleEn: 'Privacy & Data Protection Policy',
      introAr: 'نحن في محل غزل للمكياجات ومستحضرات التجميل (عين الباشا - الأردن) نلتزم التزاماً كاملاً بحماية خصوصيتكِ وسرية بياناتكِ الشخصية.',
      introEn: 'At Ghazal Cosmetics & More (Ain Al-Basha, Jordan), we are deeply committed to safeguarding your privacy and personal data.',
      contentAr: 'تُستخدم بيانات العميل حصرياً لتنفيذ وتوصيل الطلبات وإصدار الفواتير الرسمية، ولا تتم مشاركة أي بيانات شخصية مع جهات خارجية لأغراض دعائية.',
      contentEn: 'Customer data is strictly utilized for order fulfillment, invoice generation, and delivery coordination across Jordan.'
    }, { bypassCache: true }),
    getCMSContent('terms_of_service', {
      titleAr: 'الشروط والأحكام',
      titleEn: 'Terms & Conditions',
      introAr: 'مرحباً بكِ في متجر محل غزل للمكياجات ومستحضرات التجميل (عين الباشا - شارع القدس). باستخدامكِ لموقعنا الإلكتروني، فإنكِ توافقين على الالتزام بالشروط والأحكام التالية:',
      introEn: 'Welcome to Ghazal Cosmetics & More (Ain Al-Basha - Al-Quds Street). By using our website or purchasing products, you agree to comply with the following terms:',
      contentAr: 'جميع الأسعار بالدينار الأردني، وتجهز الطلبات خلال يومين إلى 3 أيام مع توفر الدفع نقداً عند الاستلام والمحافظ الإلكترونية.',
      contentEn: 'All prices are in JOD. Orders are processed and delivered within 2-3 business days with Cash on Delivery and mobile wallets available.'
    }, { bypassCache: true }),
    getCMSContent('returns_policy', {
      titleAr: 'سياسة الاستبدال والاسترجاع',
      titleEn: 'Returns & Exchanges Policy',
      introAr: 'في محل غزل للمكياجات ومستحضرات التجميل (عين الباشا)، نضع رضاكِ وسلامتكِ على رأس أولوياتنا وفقاً للضوابط الصحية وحماية المستهلك.',
      introEn: 'At Ghazal Cosmetics (Ain Al-Basha), your satisfaction and safety come first with a transparent return and exchange policy.',
      contentAr: 'يمكن الاستبدال أو الاسترجاع خلال 3 أيام من استلام الطلب بشرط بقاء المنتج مغلفاً بحالته الأصلية وغير مفتوح ومع إبراز أصل الفاتورة.',
      contentEn: 'Unopened items with factory seals intact can be exchanged or returned within 3 days accompanied by the original receipt.'
    }, { bypassCache: true }),
    getCMSContent('shipping_policy', {
      titleAr: 'معلومات وسياسة الشحن والتوصيل',
      titleEn: 'Shipping & Delivery Policy',
      introAr: 'نوفر في محل غزل لمستحضرات التجميل والمكياج (عين الباشا) خدمة توصيل آمنة ومغلفة بعناية لكافة مناطق ومحافظات المملكة الأردنية الهاشمية.',
      introEn: 'At Ghazal Cosmetics (Ain Al-Basha), we offer secure, carefully packaged delivery across all Jordan governorates.',
      contentAr: 'تتراوح مدة التوصيل بين يومين إلى 3 أيام لكافة المحافظات مع الدفع عند الاستلام والمحافظ الإلكترونية.',
      contentEn: 'Delivery takes 2 to 3 business days across all governorates with Cash on Delivery and mobile wallets.'
    }, { bypassCache: true }),
    getCMSContent<FaqItem[]>('faq_content', [], { bypassCache: true }),
    getCMSContent('store_location_info', {
      addressAr: 'المملكة الأردنية الهاشمية — عين الباشا - شارع القدس',
      addressEn: 'Hashemite Kingdom of Jordan — Ain Al-Basha - Al-Quds Street',
      hoursAr: 'يومياً: 11:30 صباحاً – 12:30 بعد منتصف الليل',
      hoursEn: 'Daily: 11:30 AM – 12:30 AM',
      phone: '+962776299243'
    }, { bypassCache: true }),
  ]);

  const initialData = {
    about: normalizePageData(aboutRaw, { titleAr: '', titleEn: '', introAr: '', introEn: '', contentAr: '', contentEn: '' }),
    privacy: normalizePageData(privacyRaw, { titleAr: '', titleEn: '', introAr: '', introEn: '', contentAr: '', contentEn: '' }),
    terms: normalizePageData(termsRaw, { titleAr: '', titleEn: '', introAr: '', introEn: '', contentAr: '', contentEn: '' }),
    returns: normalizePageData(returnsRaw, { titleAr: '', titleEn: '', introAr: '', introEn: '', contentAr: '', contentEn: '' }),
    shipping: normalizePageData(shippingRaw, { titleAr: '', titleEn: '', introAr: '', introEn: '', contentAr: '', contentEn: '' }),
    faq: Array.isArray(faqRaw) ? faqRaw : [],
    contact: {
      addressAr: String(contactRaw?.addressAr || ''),
      addressEn: String(contactRaw?.addressEn || ''),
      hoursAr: String(contactRaw?.hoursAr || 'يومياً: 11:30 صباحاً – 12:30 بعد منتصف الليل'),
      hoursEn: String(contactRaw?.hoursEn || 'Daily: 11:30 AM – 12:30 AM'),
      phone: String(contactRaw?.phone || '+962776299243'),
    },
  };

  async function handleSavePageCMS(formData: FormData): Promise<{ success: boolean; error?: string }> {
    'use server';
    try {
      await requirePermission('manage:settings');
      const key = String(formData.get('cmsKey') || '').trim();

      if (key === 'faq_content') {
        const rawFaq = String(formData.get('faqJson') || '[]');
        const parsedFaq = JSON.parse(rawFaq);
        if (!Array.isArray(parsedFaq)) {
          return { success: false, error: 'قائمة الأسئلة الشائعة غير صالحة.' };
        }
        await updateCMSContent(key, parsedFaq);
      } else if (key === 'store_location_info') {
        const addressAr = String(formData.get('addressAr') || '').trim();
        const addressEn = String(formData.get('addressEn') || '').trim();
        const hoursAr = String(formData.get('hoursAr') || '').trim();
        const hoursEn = String(formData.get('hoursEn') || '').trim();
        const phone = String(formData.get('phone') || '').trim();

        await updateCMSContent(key, { addressAr, addressEn, hoursAr, hoursEn, phone });
        await prisma.storeLocationSettings.updateMany({
          where: { id: 'default' },
          data: {
            ...(addressAr ? { addressAr } : {}),
            ...(addressEn ? { addressEn } : {}),
            ...(hoursEn || hoursAr ? { openingHours: hoursEn || hoursAr } : {}),
            ...(phone ? { phone } : {}),
          },
        }).catch(() => {});
      } else {
        await updateCMSContent(key, {
          titleAr: String(formData.get('titleAr') || ''),
          titleEn: String(formData.get('titleEn') || ''),
          introAr: String(formData.get('introAr') || ''),
          introEn: String(formData.get('introEn') || ''),
          contentAr: String(formData.get('contentAr') || ''),
          contentEn: String(formData.get('contentEn') || ''),
        });
      }

      revalidatePath('/', 'layout');
      revalidatePath('/[locale]', 'layout');
      revalidatePath('/[locale]/shipping', 'page');
      revalidatePath('/[locale]/returns', 'page');
      revalidatePath('/[locale]/faq', 'page');
      revalidatePath('/[locale]/contact', 'page');
      revalidatePath('/[locale]/about', 'page');
      revalidatePath('/[locale]/privacy', 'page');
      revalidatePath('/[locale]/terms', 'page');
      revalidatePath('/admin/content/pages');
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'فشل الحفظ' };
    }
  }

  return (
    <div className="flex flex-col md:flex-row h-screen bg-[var(--color-ivory-100)] overflow-hidden" dir="rtl">
      <AdminSidebar employeeName={session.employee.name} roleName={session?.employee?.role?.name || 'ADMIN'} />

      <main className="flex-1 overflow-y-auto p-4 md:p-8 font-sans w-full max-w-full">
        <div className="flex justify-between items-center mb-8 border-b border-[var(--color-ivory-200)] pb-4">
          <div className="flex items-center gap-4">
            <Link
              href="/admin/content"
              className="bg-white border border-zinc-200 hover:bg-zinc-100 text-zinc-700 p-2 rounded-lg transition-colors flex items-center justify-center shadow-sm shrink-0"
              title="الرجوع للصفحة السابقة"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
            </Link>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold font-heading text-[var(--color-charcoal-900)]">
                إدارة صفحات الموقع (خدمة العملاء وعن غزل)
              </h1>
              <p className="text-zinc-650 text-xs md:text-sm mt-1">
                تعديل كافة الصفحات المرتبطة بالفوتر والأسئلة الشائعة وساعات الدوام مع الحفظ المباشر في قاعدة البيانات.
              </p>
            </div>
          </div>
        </div>

        <AdminPagesEditorClient initialData={initialData} saveAction={handleSavePageCMS} />
      </main>
    </div>
  );
}

import { prisma } from '@/lib/db';
import Link from 'next/link';
import { filsToDisplay } from '@/lib/money';
import { ShopFilters } from '@/components/ShopFilters';
import { MobileCategoriesFeed } from '@/components/MobileCategoriesFeed';
import { PaginatedProductGrid } from '@/components/PaginatedProductGrid';
import type { Metadata } from 'next';
import { Sparkles, ShoppingBag, ArrowLeft, Tag } from 'lucide-react';
import { computeProductPromotionPricing, extractTargetProductIds } from '@/lib/promotions';
import { loadActivePromotions } from '@/lib/promotions-server';
import { getProductCustomBadges } from '@/actions/products';
import { getSynchronizedCategories } from '@/actions/categories';

export const dynamic = 'force-dynamic';

const BASE_URL = 'https://www.ghazal-mackup.com';

// In-memory cache for static lookup metadata (genders, fragrance families)
let cachedGenders: any[] | null = null;
let gendersExpiresAt = 0;
async function getCachedGenders() {
  const now = Date.now();
  if (cachedGenders && gendersExpiresAt > now) return cachedGenders;
  try {
    const list = await prisma.gender.findMany({ orderBy: { name: 'asc' } });
    cachedGenders = list;
    gendersExpiresAt = now + 300_000;
    return list;
  } catch {
    return cachedGenders || [];
  }
}

let cachedFamilies: any[] | null = null;
let familiesExpiresAt = 0;
async function getCachedFragranceFamilies() {
  const now = Date.now();
  if (cachedFamilies && familiesExpiresAt > now) return cachedFamilies;
  try {
    const list = await prisma.fragranceFamily.findMany({ orderBy: { name: 'asc' } });
    cachedFamilies = list;
    familiesExpiresAt = now + 300_000;
    return list;
  } catch {
    return cachedFamilies || [];
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const isAr = locale === 'ar';
  return {
    title: isAr
      ? 'متجر غزل للمكياج والعناية | عين الباشا — GHAZAL'
      : 'GHAZAL Cosmetics Shop | Ain Al-Basha, Jordan',
    description: isAr
      ? 'تسوقي أفضل الماركات لمستحضرات التجميل، المكياج، العناية بالبشرة والشعر، والعطور في محل غزل للمكياجات - عين الباشا مع توصيل لجميع المحافظات.'
      : 'Shop cosmetics, makeup, skincare, haircare and perfumes from Ghazal Cosmetics in Ain Al-Basha with delivery across Jordan.',
    alternates: {
      canonical: `${BASE_URL}/${locale}/shop`,
      languages: { ar: `${BASE_URL}/ar/shop`, en: `${BASE_URL}/en/shop` },
    },
    openGraph: {
      title: isAr ? 'متجر غزل للمكياج والعناية' : 'GHAZAL Cosmetics Shop',
      description: isAr ? 'جمالك في مكان واحد • ماركات عالمية ومحلية مختارة' : 'Your beauty in one place',
      url: `${BASE_URL}/${locale}/shop`,
      locale: isAr ? 'ar_JO' : 'en_US',
    },
  };
}

// Fallback beauty catalog if DB is empty or during local dev
const fallbackCatalog: any[] = [];

export default async function ShopPage({ 
  params, 
  searchParams 
}: { 
  params: Promise<{ locale: string }>; 
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { locale = 'ar' } = await params;
  const isAr = locale === 'ar';
  const sp = await searchParams;
  
  const q = typeof sp.q === 'string' ? sp.q : typeof sp.search === 'string' ? sp.search : '';
  const rawCategory = typeof sp.category === 'string' ? sp.category.trim() : '';
  const isAllCategory = !rawCategory || rawCategory === '*' || rawCategory.toLowerCase() === 'all';
  const categoryParam = isAllCategory ? '' : rawCategory;
  const filterParam = typeof sp.filter === 'string' ? sp.filter : '';
  const genderStr = typeof sp.gender === 'string' ? sp.gender : '';
  const familyStr = typeof sp.family === 'string' ? sp.family : '';

  // Normalized category slug
  const normalizedCategory = 
    categoryParam === 'perfumes' ? 'fragrances' :
    categoryParam === 'tools' ? 'beauty-tools' :
    categoryParam;

  // Active storefront promotions from DB /admin/rewards
  const activePromos = await loadActivePromotions('STOREFRONT');
  const promoTargetIds = extractTargetProductIds(activePromos);

  let products: any[] = [];
  let totalCount = 0;
  let categories: any[] = [];
  let genders: any[] = [];
  let families: any[] = [];
  let customBadges: Record<string, string> = {};

  let dbSuccess = false;

  try {
    // Build the unified storefront query; channel controls operations, while
    // isVisible controls whether a product is published.
    const where: any = { 
      isVisible: true,
      category: {
        isActive: true
      }
    };
    
    if (categoryParam) {
      where.category = {
        isActive: true,
        OR: [
          { slug: normalizedCategory },
          { slug: categoryParam },
          { id: categoryParam },
          { parent: { slug: normalizedCategory } }
        ]
      };
    }

    if (filterParam === 'offers') {
      const orConditions: any[] = [
        { category: { slug: 'offers-gifts' } },
        { category: { slug: 'offers' } },
        { category: { name: { contains: 'عروض' } } }
      ];
      if (promoTargetIds.length > 0) {
        orConditions.push(
          { id: { in: promoTargetIds } },
          { slug: { in: promoTargetIds } }
        );
      }
      where.OR = orConditions;
    }

    if (genderStr) where.genderId = genderStr;
    if (familyStr) where.familyId = familyStr;
    
    if (q) {
      where.OR = [
        { nameAr: { contains: q, mode: 'insensitive' } },
        { nameEn: { contains: q, mode: 'insensitive' } },
        { sku: { contains: q, mode: 'insensitive' } }
      ];
    }

    const [dbProducts, dbTotal, allSyncedCats, dbGenders, dbFamilies, fetchedBadges] = await Promise.all([
      prisma.product.findMany({
        where,
        take: filterParam === 'offers' ? 100 : 40,
        skip: 0,
        select: {
          id: true,
          slug: true,
          variantType: true,
          nameAr: true,
          nameEn: true,
          shortDescription: true,
          rating: true,
          reviewsCount: true,
          reviewReasons: true,
          category: { select: { id: true, name: true, slug: true } },
          brand: { select: { id: true, name: true, nameAr: true } },
          variants: {
            where: { isActive: true },
            orderBy: { price: 'asc' },
            select: {
              id: true,
              size: true,
              shade: true,
              colorName: true,
              colorHex: true,
              price: true,
              compareAt: true,
              isActive: true,
            }
          },
          images: {
            orderBy: { order: 'asc' },
            select: { id: true, url: true, isMain: true, order: true }
          },
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.product.count({ where }),
      getSynchronizedCategories(),
      getCachedGenders(),
      getCachedFragranceFamilies(),
      getProductCustomBadges(),
    ]);

    // Filter to active root categories for the filter sidebar
    const dbCats = allSyncedCats.filter(c => !c.parentId && c.isActive !== false);

    customBadges = fetchedBadges || {};

    products = dbProducts.map((p: any) => {
      const publicVariants = (p.variants || []).map((v: any) => {
        const { costPrice: _costPrice, ...safeVariant } = v;
        return safeVariant;
      });
      const lowestPrice = publicVariants.length > 0 ? Math.min(...publicVariants.map((v: any) => v.price)) : 0;
      const pricing = computeProductPromotionPricing({ ...p, variants: publicVariants, priceFils: lowestPrice }, 'STOREFRONT', activePromos);

      return {
        ...p,
        variants: publicVariants,
        tag: (p.reviewReasons?.startsWith('TAG:') ? p.reviewReasons.replace('TAG:', '') : null) || customBadges[p.id] || customBadges[p.slug] || p.tag || undefined,
        priceFils: pricing.priceFils,
        originalPriceFils: pricing.originalPriceFils,
        compareAtPriceFils: pricing.compareAtPriceFils,
        discountPercent: pricing.discountPercent,
        hasOffer: pricing.hasOffer,
      };
    });

    totalCount = dbTotal;
    categories = dbCats;
    genders = dbGenders;
    families = dbFamilies;
    dbSuccess = true;
  } catch (error) {
    console.error('[ShopPage] Database query failed:', error instanceof Error ? error.message : error);
    dbSuccess = false;
  }

  if (!dbSuccess && categories.length === 0) {
    categories = [
      { id: 'cat-makeup', name: 'المكياج', slug: 'makeup' },
      { id: 'cat-skincare', name: 'العناية بالبشرة', slug: 'skincare' },
      { id: 'cat-haircare', name: 'العناية بالشعر', slug: 'haircare' },
      { id: 'cat-fragrances', name: 'العطور', slug: 'fragrances' },
      { id: 'cat-beauty-tools', name: 'أدوات التجميل', slug: 'beauty-tools' },
      { id: 'cat-accessories', name: 'الإكسسوارات', slug: 'accessories' },
    ];
  }

  // Category-specific rich content headers (كلام مناسب لكل قسم)
  const categoryHeaders: Record<string, { title: string; subtitle: string; badge: string }> = {
    all: {
      badge: isAr ? 'تشكيلة الجمال والأناقة' : 'Complete Beauty Catalog',
      title: isAr ? 'متجر غزل لمستحضرات التجميل والعناية' : 'Ghazal Beauty Collection',
      subtitle: isAr 
        ? 'تسوقي أحدث صيحات المكياج، العناية بالبشرة والشعر، وأرقى العطور مع خدمة التوصيل لكافة المحافظات والدفع عند الاستلام.'
        : 'Discover cosmetics, skincare, haircare, and fragrances with fast delivery across Jordan.',
    },
    makeup: {
      badge: isAr ? 'إشراقة وإطلالة ساحرة' : 'Radiant Glamour',
      title: isAr ? 'عالم المكياج ومستحضرات التجميل' : 'Makeup & Cosmetics',
      subtitle: isAr
        ? 'أحدث كريمات الأساس، أحمر الشفاه، الماسكارا، وباليتات الظلال من أشهر الماركات العالمية لإبراز جمالكِ الطبيعي وتألقكِ في كل مناسبة.'
        : 'Explore foundations, lipsticks, mascaras, and eyeshadow palettes from top global beauty brands.',
    },
    skincare: {
      badge: isAr ? 'نضارة وصحة البشرة' : 'Healthy Radiant Skin',
      title: isAr ? 'العناية الفائقة بالبشرة' : 'Skincare & Essentials',
      subtitle: isAr
        ? 'سيرومات علاجية مركزة، غسولات لطيفة، ومرطبات طبية معتمدة لحماية وتجديد خلايا بشرتكِ ومنحها الإشراقة والصفاء الدائم.'
        : 'Targeted serums, gentle cleansers, and dermatologist-tested moisturizers for glowing skin.',
    },
    haircare: {
      badge: isAr ? 'حيوية ولمعان الشعر' : 'Hair Health & Vitality',
      title: isAr ? 'العناية وترميم الشعر' : 'Haircare & Treatments',
      subtitle: isAr
        ? 'أفضل الزيوت المغذية، الشامبوهات المعالجة، وماسكات الأرغان لترميم التلف وفك التشابك لشعر ناعم، صحي، وحريري الملمس.'
        : 'Nourishing oils, restorative shampoos, and intensive hair masks for healthy hair.',
    },
    fragrances: {
      badge: isAr ? 'عبير وأناقة تدوم' : 'Long-Lasting Scents',
      title: isAr ? 'العطور الفاخرة والنفحات الشرقية' : 'Luxury Perfumes & Scents',
      subtitle: isAr
        ? 'باقة عطرية مميزة تجمع بين الفواحان العالي والثبات الطويل بتركيزات راقية تلائم جميع الأوقات والمناسبات الخاصة.'
        : 'Exquisite fragrance compositions with exceptional sillage and longevity.',
    },
    perfumes: {
      badge: isAr ? 'عبير وأناقة تدوم' : 'Long-Lasting Scents',
      title: isAr ? 'العطور الفاخرة والنفحات الشرقية' : 'Luxury Perfumes & Scents',
      subtitle: isAr
        ? 'باقة عطرية مميزة تجمع بين الفواحان العالي والثبات الطويل بتركيزات راقية تلائم جميع الأوقات والمناسبات الخاصة.'
        : 'Exquisite fragrance compositions with exceptional sillage and longevity.',
    },
    accessories: {
      badge: isAr ? 'لمسات أنيقة وهدايا' : 'Chic Accents & Gifts',
      title: isAr ? 'الإكسسوارات وبكجات الهدايا' : 'Accessories & Gift Sets',
      subtitle: isAr
        ? 'حقائب مكياج مخملية، إكسسوارات أنيقة، وبكجات هدايا صممت لتضفي لمسة رقي وجمال على كل تفاصيلكِ وتكون هدية مثالية لمن تحبين.'
        : 'Cosmetic pouches, elegant accessories, and curated gift boxes for all occasions.',
    },
    'beauty-tools': {
      badge: isAr ? 'تطبيق احترافي دقيق' : 'Pro Application Tools',
      title: isAr ? 'أدوات وفرش المكياج الاحترافية' : 'Beauty & Makeup Tools',
      subtitle: isAr
        ? 'فرش ناعمة عالية الجودة وإسفنجات دمج متطورة تمنحكِ توزيعاً متجانساً واحترافياً لمكياجكِ دون أي تكتل أو هدر للمنتج.'
        : 'Professional blenders, ultra-soft brushes, and precision tools for flawless application.',
    },
    tools: {
      badge: isAr ? 'تطبيق احترافي دقيق' : 'Pro Application Tools',
      title: isAr ? 'أدوات وفرش المكياج الاحترافية' : 'Beauty & Makeup Tools',
      subtitle: isAr
        ? 'فرش ناعمة عالية الجودة وإسفنجات دمج متطورة تمنحكِ توزيعاً متجانساً واحترافياً لمكياجكِ دون أي تكتل أو هدر للمنتج.'
        : 'Professional blenders, ultra-soft brushes, and precision tools for flawless application.',
    },
    offers: {
      badge: isAr ? 'العروض والتخفيضات' : 'Special Offers',
      title: isAr ? 'العروض والتخفيضات' : 'Offers & Discounts',
      subtitle: isAr
        ? 'خصومات وعروض على أفضل منتجات التجميل والمكياج بأسعار خاصة ولفترة محدودة.'
        : 'Discounts on top beauty products for a limited time.',
    },
    'offers-gifts': {
      badge: isAr ? 'هدايا وبكجات حصرية' : 'Exclusive Gifts & Sets',
      title: isAr ? 'هدايا وعروض غزل المميزة' : 'Ghazal Special Gifts & Offers',
      subtitle: isAr
        ? 'باقات تجميل متكاملة، بوكسات هدايا فاخرة، وتخفيضات استثنائية تناسب ذوقك الراقي.'
        : 'Curated beauty bundles, luxury gift sets, and exceptional discounts.',
    },
    bodycare: {
      badge: isAr ? 'نعومة وانتعاش يدوم' : 'Soft & Fresh Skin',
      title: isAr ? 'العناية الفائقة بالجسم' : 'Body Care Collection',
      subtitle: isAr
        ? 'لوشنات مرطبة، مقشرات طبيعية، وزيوت معطرة لتغذية بشرة جسمك ومنحها ملمساً حريرياً ورائحة جذابة.'
        : 'Moisturizing lotions, body scrubs, and scented oils for soft, glowing skin.',
    },
    sunscreens: {
      badge: isAr ? 'حماية فائقة من أشعة الشمس' : 'Superior Sun Protection',
      title: isAr ? 'واقيات الشمس الطبية' : 'Sun Protection & Sunscreens',
      subtitle: isAr
        ? 'واقيات شمس طبية بمعامل حماية عالي SPF 50+ تحمي بشرتك من التصبغات والحروق بتركيبات خفيفة وغير دهنية.'
        : 'Broad-spectrum SPF 50+ sunscreens protecting against UVA/UVB rays with lightweight formulas.',
    },
    deodorants: {
      badge: isAr ? 'انتعاش وحماية على مدار الساعة' : '24h Freshness & Care',
      title: isAr ? 'مزيلات العرق والانتعاش' : 'Deodorants & Freshness',
      subtitle: isAr
        ? 'تشكيلة مميزة من مزيلات العرق الطبية واللطيفة على البشرة لتمنحكِ ثقة وانتعاشاً يدوم طوال اليوم.'
        : 'Gentle, dermatologist-tested deodorants and antiperspirants for all-day freshness.',
    },
  };

  const currentHeaderKey = filterParam === 'offers' 
    ? 'offers' 
    : (categoryParam ? normalizedCategory : 'all');
  const activeHeader = categoryHeaders[currentHeaderKey] || categoryHeaders['all'];

  const displayTitle = q ? (isAr ? `نتائج البحث عن: "${q}"` : `Search results for: "${q}"`) : activeHeader.title;
  const displaySubtitle = q ? (isAr ? `وجدنا ${totalCount} منتج يطابق معايير بحثكِ` : `Found ${totalCount} matching items`) : activeHeader.subtitle;
  const displayBadge = q ? (isAr ? 'البحث في المتجر' : 'Store Search') : activeHeader.badge;

  // Group filtered products by category for the mobile feed
  const categoriesMap = new Map();
  for (const product of products) {
    const catId = product.categoryId || product.category?.id || 'general';
    const catName = product.category?.name || 'المنتجات';
    const catSlug = product.category?.slug || 'shop';
    if (!categoriesMap.has(catId)) {
      categoriesMap.set(catId, {
        id: catId,
        name: catName,
        slug: catSlug,
        products: []
      });
    }
    categoriesMap.get(catId).products.push(product);
  }
  const groupedCategories = Array.from(categoriesMap.values());

  return (
    <div className="bg-white min-h-screen pb-20 font-sans" dir={isAr ? 'rtl' : 'ltr'} style={{ backgroundColor: '#ffffff', colorScheme: 'only light' }}>
      {/* Header Banner - Hot Pink Accent */}
      <div className="bg-gradient-to-r from-[#1A1A1A] via-[#2A1020] to-[#1A1A1A] text-white py-12 md:py-16 text-center border-b-4 border-[#E6007E] relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(#E6007E_1px,transparent_1px)] [background-size:24px_24px] opacity-15" />
        
        <div className="container mx-auto px-6 relative z-10 max-w-3xl">
          <h1 className="text-3xl md:text-5xl font-extrabold font-heading mb-3 text-white tracking-tight">
            {displayTitle}
          </h1>
          <p className="text-zinc-300 text-sm md:text-base leading-relaxed max-w-2xl mx-auto">
            {displaySubtitle}
          </p>
        </div>
      </div>

      <div className="container mx-auto px-4 md:px-6 mt-8 flex flex-col gap-6">
        
        {/* Inline Top Filters */}
        <div className="mb-6">
          <ShopFilters 
            categories={categories} 
            genders={genders}
            families={families}
            initialCategory={categoryParam}
            initialGender={genderStr}
            initialFamily={familyStr}
          />
        </div>

        {/* Product Grid */}
        <main className="w-full overflow-hidden">
          <PaginatedProductGrid 
            key={`${categoryParam}-${q}-${filterParam}-${genderStr}-${familyStr}`}
            initialProducts={products}
            totalCount={totalCount}
            locale={locale}
            filters={{ categoryId: categoryParam, genderId: genderStr, familyId: familyStr, q, filter: filterParam }}
          />
        </main>
      </div>
    </div>
  );
}

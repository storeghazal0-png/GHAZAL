export interface PromotionRecord {
  id: string;
  code: string;
  title: string;
  targetProductId?: string; // Product ID or slug (تحديد صنف معين)
  targetProductName?: string;
  channel: 'STOREFRONT' | 'POS' | 'BOTH';
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number; // e.g. 15 for 15% or 2000 for 2.000 JOD
  calculatedPercentage?: number;
  maxDiscountFils?: number;
  minOrderTotalFils?: number;
  startsAt: string;
  endsAt: string;
  usageCount: number;
  usageLimit?: number;
  isActive: boolean;
  createdAt: string;
}

/**
 * Normalizes a start-date string. Date-only strings (YYYY-MM-DD) are treated
 * as starting at midnight Jordan time (+03:00) so rules starting "today" are
 * immediately active even between 00:00 and 03:00 AM local time.
 */
export function normalizeStartDate(startsAt?: string | null): Date | null {
  if (!startsAt) return null;
  const trimmed = startsAt.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T00:00:00+03:00`);
  }
  const d = new Date(trimmed);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Normalizes an end-date string. Date-only strings (YYYY-MM-DD) are treated
 * as expiring at the end of that day (23:59:59.999Z) so rules ending "today"
 * stay active through the entire selected day.
 */
export function normalizeEndDate(endsAt?: string | null): Date | null {
  if (!endsAt) return null;
  const trimmed = endsAt.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T23:59:59.999Z`);
  }
  const d = new Date(trimmed);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Converts active targeted product-discount reward rules into PromotionRecord entries.
 * Used both when persisting synced promotions and when hydrating from DB on cold starts.
 */
export function buildPromotionsFromRewardRules(rules: any[]): PromotionRecord[] {
  if (!Array.isArray(rules)) return [];
  const result: PromotionRecord[] = [];
  const now = new Date();

  for (const rule of rules) {
    if (
      !rule ||
      (rule.rewardType !== 'FIXED_DISCOUNT' && rule.rewardType !== 'PERCENTAGE_DISCOUNT') ||
      rule.targetScope !== 'SPECIFIC_PRODUCTS' ||
      !Array.isArray(rule.targetProductIds) ||
      rule.targetProductIds.length === 0 ||
      !rule.isActive
    ) {
      continue;
    }

    const startDt = normalizeStartDate(rule.startsAt);
    if (startDt && startDt > now) continue;
    const endDt = normalizeEndDate(rule.endsAt);
    if (endDt && endDt < now) continue;
    if (rule.totalUsageLimit && (rule.currentUsageCount || 0) >= rule.totalUsageLimit) continue;

    const promoChannel: 'STOREFRONT' | 'POS' | 'BOTH' =
      rule.channel === 'ONLINE'
        ? 'STOREFRONT'
        : rule.channel === 'POS'
          ? 'POS'
          : 'BOTH';
    const discountType: 'FIXED' | 'PERCENTAGE' =
      rule.rewardType === 'FIXED_DISCOUNT' ? 'FIXED' : 'PERCENTAGE';

    for (const prodId of rule.targetProductIds) {
      const prodInfo = rule.targetProductsInfo?.find((p: any) => p.id === prodId);
      result.push({
        id: `rew-promo-${rule.id}-${prodId}`,
        code: `REW-${String(rule.id || '').slice(-4)}-${String(prodId || '').slice(-4)}`,
        title: rule.title || '',
        targetProductId: prodId,
        targetProductName: prodInfo?.nameAr || '',
        channel: promoChannel,
        discountType,
        discountValue: Number(rule.discountValue) || 0,
        calculatedPercentage: rule.rewardType === 'PERCENTAGE_DISCOUNT' ? Number(rule.discountValue) || 0 : undefined,
        maxDiscountFils: rule.maxDiscountFils,
        minOrderTotalFils: rule.minSpendFils || 0,
        startsAt: rule.startsAt || now.toISOString(),
        endsAt: rule.endsAt || new Date(Date.now() + 86400000 * 365).toISOString(),
        usageCount: rule.currentUsageCount || 0,
        usageLimit: rule.totalUsageLimit,
        isActive: true,
        createdAt: rule.createdAt || now.toISOString(),
      });
    }
  }

  return result;
}

/**
 * Filters a promotion list for active promotions matching a specific channel.
 */
export function filterActivePromotions(
  promos: PromotionRecord[],
  channel: 'STOREFRONT' | 'POS' = 'STOREFRONT',
  now: Date = new Date()
): PromotionRecord[] {
  if (!Array.isArray(promos)) return [];
  return promos.filter(p => {
    if (!p || !p.isActive) return false;
    if (p.channel !== 'BOTH' && p.channel !== channel) return false;
    const startDt = normalizeStartDate(p.startsAt);
    if (startDt && startDt > now) return false;
    const endDt = normalizeEndDate(p.endsAt);
    if (endDt && endDt < now) return false;
    if (p.usageLimit && (p.usageCount || 0) >= p.usageLimit) return false;
    return true;
  });
}

/**
 * Extracts all targeted product IDs / slugs from an active promotions list.
 */
export function extractTargetProductIds(promos: PromotionRecord[]): string[] {
  const ids = new Set<string>();
  for (const p of promos) {
    if (!p.targetProductId) continue;
    for (const part of p.targetProductId.split(',')) {
      const clean = part.trim();
      if (clean) ids.add(clean);
    }
  }
  return Array.from(ids);
}

/**
 * Returns all resilient promotions stored in the global registry.
 */
export function getStoredPromotions(): PromotionRecord[] {
  if (typeof globalThis !== 'undefined' && (globalThis as any).__ghazal_resilient_promotions) {
    return (globalThis as any).__ghazal_resilient_promotions as PromotionRecord[];
  }
  return [];
}

/**
 * Returns active promotions for a specific channel ('STOREFRONT' | 'POS').
 */
export function getActivePromotions(channel: 'STOREFRONT' | 'POS' = 'STOREFRONT'): PromotionRecord[] {
  return filterActivePromotions(getStoredPromotions(), channel);
}

/**
 * Finds the best active promotion for a given product (by id, slug, or sku).
 * ONLY returns a promotion if explicitly targeted.
 */
export function findActivePromotionForProduct(
  productId?: string,
  productSlugOrSku?: string,
  channel: 'STOREFRONT' | 'POS' = 'STOREFRONT',
  activePromos?: PromotionRecord[],
  extraIdentifier?: string
): PromotionRecord | null {
  const promos = activePromos || getActivePromotions(channel);
  if (!promos || promos.length === 0) return null;

  const keys = [productId, productSlugOrSku, extraIdentifier]
    .map(k => (k || '').trim().toLowerCase())
    .filter(Boolean);
  if (keys.length === 0) return null;

  const matching = promos.filter(p => {
    if (!p.targetProductId) return false;
    const targets = p.targetProductId.split(',').map(s => s.trim().toLowerCase());
    return keys.some(k => targets.includes(k));
  });

  if (matching.length === 0) return null;
  if (matching.length === 1) return matching[0];

  // Pick the highest discount if multiple active promotions target the same product
  return matching.sort((a, b) => (b.discountValue || 0) - (a.discountValue || 0))[0];
}

/**
 * Applies a promotion discount to a single price in fils.
 */
export function applyPromotionToPrice(
  basePriceFils: number,
  promo: PromotionRecord
): {
  discountedPrice: number;
  discountAmount: number;
  discountPercent: number;
} {
  if (basePriceFils <= 0) {
    return { discountedPrice: 0, discountAmount: 0, discountPercent: 0 };
  }

  let discountAmount = 0;

  if (promo.discountType === 'PERCENTAGE') {
    // Fractional percentages (e.g. 33.333) are applied as entered; only the fils amount is rounded.
    const rawPct = Math.min(99, Math.max(1, Number(promo.discountValue) || 0));
    discountAmount = Math.round(basePriceFils * (rawPct / 100));
    if (promo.maxDiscountFils && promo.maxDiscountFils > 0) {
      discountAmount = Math.min(discountAmount, promo.maxDiscountFils);
    }
  } else {
    discountAmount = promo.discountValue > 100 ? promo.discountValue : Math.round(promo.discountValue * 1000);
  }

  const discountedPrice = Math.max(0, basePriceFils - discountAmount);
  const actualDiscount = basePriceFils - discountedPrice;
  const discountPercent =
    actualDiscount > 0
      ? Math.min(99, Math.max(1, Math.round((actualDiscount / basePriceFils) * 100)))
      : 0;

  return {
    discountedPrice,
    discountAmount: actualDiscount,
    discountPercent,
  };
}

/**
 * Computes promotional pricing for a product.
 * CRITICAL RULE: If no active promotion exists for this product,
 * hasOffer is FALSE and NO discount or original price is returned.
 */
export function computeProductPromotionPricing<T extends {
  id: string;
  slug?: string;
  sku?: string;
  priceFils?: number;
  variants?: any[];
}>(
  product: T,
  channel: 'STOREFRONT' | 'POS' = 'STOREFRONT',
  activePromos?: PromotionRecord[]
): T & {
  hasOffer: boolean;
  effectivePriceFils: number;
  originalPriceFils?: number;
  compareAtPriceFils?: number;
  discountPercent?: number;
  promotion: PromotionRecord | null;
} {
  const basePrice = product.priceFils
    ? product.priceFils
    : (product.variants?.length ? Math.min(...product.variants.map((v: any) => v.price)) : 10000);

  const promo = findActivePromotionForProduct(
    product.id,
    product.slug || product.sku,
    channel,
    activePromos
  );

  if (!promo) {
    return {
      ...product,
      hasOffer: false,
      effectivePriceFils: basePrice,
      priceFils: basePrice,
      originalPriceFils: undefined,
      compareAtPriceFils: undefined,
      discountPercent: undefined,
      promotion: null,
    };
  }

  const { discountedPrice, discountPercent } = applyPromotionToPrice(basePrice, promo);

  return {
    ...product,
    hasOffer: discountedPrice < basePrice,
    effectivePriceFils: discountedPrice,
    priceFils: discountedPrice,
    originalPriceFils: discountedPrice < basePrice ? basePrice : undefined,
    compareAtPriceFils: discountedPrice < basePrice ? basePrice : undefined,
    discountPercent: discountedPrice < basePrice ? discountPercent : undefined,
    promotion: promo,
  };
}

/**
 * Applies active POS promotions to a list of POS catalog products & their variants
 * without mutating the source objects.
 */
export function applyPromotionsToPOSProducts<T extends {
  id: string;
  slug?: string;
  sku?: string;
  variants?: any[];
}>(
  products: T[],
  activePromos: PromotionRecord[]
): T[] {
  if (!Array.isArray(products) || products.length === 0) return products;
  if (!Array.isArray(activePromos) || activePromos.length === 0) return products;

  return products.map((p) => {
    const promo = findActivePromotionForProduct(p.id, p.slug, 'POS', activePromos, p.sku);
    if (!promo || !Array.isArray(p.variants)) return p;

    let productDiscountPercent: number | undefined;
    let productOriginalPriceFils: number | undefined;

    const discountedVariants = p.variants.map((v: any) => {
      const basePrice = Number(v.price) || 0;
      const { discountedPrice, discountPercent } = applyPromotionToPrice(basePrice, promo);
      const hasOffer = discountedPrice < basePrice;
      if (hasOffer) {
        if (productDiscountPercent === undefined) productDiscountPercent = discountPercent;
        if (productOriginalPriceFils === undefined || basePrice < productOriginalPriceFils) {
          productOriginalPriceFils = basePrice;
        }
      }
      return {
        ...v,
        price: discountedPrice,
        compareAt: hasOffer ? basePrice : v.compareAt,
        hasOffer,
        discountPercent: hasOffer ? discountPercent : undefined,
        promotionTitle: hasOffer ? promo.title : undefined,
      };
    });

    return {
      ...p,
      hasOffer: Boolean(productDiscountPercent),
      discountPercent: productDiscountPercent,
      promotionTitle: productDiscountPercent ? promo.title : undefined,
      originalPriceFils: productOriginalPriceFils,
      variants: discountedVariants,
    };
  });
}

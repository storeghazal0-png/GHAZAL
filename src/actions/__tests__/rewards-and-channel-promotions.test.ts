import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const { mockSiteSettings, mockProductFindMany, mockInvalidateLivePOSCatalog } = vi.hoisted(() => {
  const store = new Map<string, string>();
  return {
    mockSiteSettings: {
      store,
      findUnique: vi.fn(async ({ where }: any) => {
        const val = store.get(where.key);
        return val !== undefined ? { key: where.key, value: val } : null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const keys: string[] = where?.key?.in || [];
        return keys
          .filter((k) => store.has(k))
          .map((k) => ({ key: k, value: store.get(k)! }));
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const val = update?.value ?? create?.value;
        store.set(where.key, val);
        return { key: where.key, value: val };
      }),
    },
    mockProductFindMany: vi.fn(async () => [
      {
        id: 'prod-1',
        nameAr: 'سيروم غزل',
        sku: 'SKU-1',
        images: [{ url: '/p1.png' }],
        variants: [{ price: 10000, costPrice: 5000, barcode: '111111' }],
      },
      {
        id: 'prod-2',
        nameAr: 'كريم مرطب',
        sku: 'SKU-2',
        images: [{ url: '/p2.png' }],
        variants: [{ price: 20000, costPrice: 10000, barcode: '222222' }],
      },
    ]),
    mockInvalidateLivePOSCatalog: vi.fn(async () => {}),
  };
});

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock('@/lib/dal', () => ({
  requireAuth: vi.fn(async () => ({ employeeId: 'emp-1' })),
  requirePermission: vi.fn(async () => ({ employeeId: 'emp-1' })),
}));
vi.mock('@/actions/pos', () => ({
  invalidateLivePOSCatalog: mockInvalidateLivePOSCatalog,
}));
vi.mock('@/lib/db', () => ({
  prisma: {
    siteSettings: mockSiteSettings,
    product: {
      findMany: mockProductFindMany,
    },
    productVariant: {
      findMany: vi.fn(async () => []),
    },
  },
}));

import {
  applyPromotionToPrice,
  applyPromotionsToPOSProducts,
  buildPromotionsFromRewardRules,
  computeProductPromotionPricing,
  filterActivePromotions,
  normalizeEndDate,
} from '@/lib/promotions';
import { loadActivePromotions } from '@/lib/promotions-server';
import {
  createOrUpdateRewardRuleAction,
  evaluateCartRewardsAction,
  toggleRewardRuleStatusAction,
} from '@/actions/rewards';

describe('Rewards & Channel-Specific Promotions (Storefront & POS)', () => {
  beforeEach(() => {
    mockSiteSettings.store.clear();
    (globalThis as any).__ghazal_resilient_promotions = undefined;
    (globalThis as any).__ghazal_reward_rules = undefined;
    vi.clearAllMocks();
  });

  it('normalizes date-only endsAt strings to 23:59:59.999Z so rules ending today stay active', () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const normalized = normalizeEndDate(todayStr);
    expect(normalized).not.toBeNull();
    expect(normalized!.toISOString()).toBe(`${todayStr}T23:59:59.999Z`);
    expect(normalized!.getTime()).toBeGreaterThanOrEqual(Date.now() - 1000);
  });

  it('isolates ONLINE, POS, and BOTH channel promotions cleanly', async () => {
    const rules = [
      {
        id: 'rew-online',
        title: 'عرض المتجر',
        rewardType: 'PERCENTAGE_DISCOUNT',
        channel: 'ONLINE',
        targetScope: 'SPECIFIC_PRODUCTS',
        targetProductIds: ['prod-1'],
        discountValue: 20,
        minSpendFils: 0,
        isActive: true,
        startsAt: new Date(Date.now() - 60_000).toISOString(),
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        currentUsageCount: 0,
      },
      {
        id: 'rew-pos',
        title: 'عرض الكاشير',
        rewardType: 'PERCENTAGE_DISCOUNT',
        channel: 'POS',
        targetScope: 'SPECIFIC_PRODUCTS',
        targetProductIds: ['prod-2'],
        discountValue: 15,
        minSpendFils: 0,
        isActive: true,
        startsAt: new Date(Date.now() - 60_000).toISOString(),
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        currentUsageCount: 0,
      },
    ];

    // Cold start simulation: stored only in DB, globalThis is empty
    mockSiteSettings.store.set('ghazal_reward_rules', JSON.stringify(rules));

    const storefrontPromos = await loadActivePromotions('STOREFRONT');
    expect(storefrontPromos).toHaveLength(1);
    expect(storefrontPromos[0].targetProductId).toBe('prod-1');
    expect(storefrontPromos[0].channel).toBe('STOREFRONT');

    const posPromos = await loadActivePromotions('POS');
    expect(posPromos).toHaveLength(1);
    expect(posPromos[0].targetProductId).toBe('prod-2');
    expect(posPromos[0].channel).toBe('POS');
  });

  it('computes exact percentage discount pricing for both Storefront and POS without mutation', () => {
    const promos = buildPromotionsFromRewardRules([
      {
        id: 'rew-both',
        title: 'خصم مشترك 25%',
        rewardType: 'PERCENTAGE_DISCOUNT',
        channel: 'BOTH',
        targetScope: 'SPECIFIC_PRODUCTS',
        targetProductIds: ['prod-1'],
        discountValue: 25,
        maxDiscountFils: 3000,
        minSpendFils: 0,
        isActive: true,
        startsAt: new Date(Date.now() - 60_000).toISOString(),
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        currentUsageCount: 0,
      },
    ]);

    const storefrontActive = filterActivePromotions(promos, 'STOREFRONT');
    const posActive = filterActivePromotions(promos, 'POS');

    // Storefront pricing on 10.000 JOD -> 25% = 2.500 JOD off -> 7.500 JOD
    const sfPricing = computeProductPromotionPricing(
      { id: 'prod-1', slug: 'serum-ghazal', priceFils: 10000 },
      'STOREFRONT',
      storefrontActive
    );
    expect(sfPricing.hasOffer).toBe(true);
    expect(sfPricing.priceFils).toBe(7500);
    expect(sfPricing.originalPriceFils).toBe(10000);
    expect(sfPricing.discountPercent).toBe(25);

    // Max discount cap check (20.000 JOD -> 25% = 5.000 JOD, capped at 3.000 JOD -> 17.000 JOD)
    const capped = applyPromotionToPrice(20000, storefrontActive[0]);
    expect(capped.discountedPrice).toBe(17000);
    expect(capped.discountAmount).toBe(3000);

    // POS catalog pricing without mutating source
    const sourcePOS = [
      { id: 'prod-1', sku: 'SKU-1', variants: [{ id: 'v1', price: 10000 }] },
      { id: 'prod-3', sku: 'SKU-3', variants: [{ id: 'v3', price: 15000 }] },
    ];
    const discountedPOS = applyPromotionsToPOSProducts(sourcePOS, posActive);
    expect(sourcePOS[0].variants[0].price).toBe(10000); // source untouched
    expect((discountedPOS[0] as any).hasOffer).toBe(true);
    expect((discountedPOS[0] as any).discountPercent).toBe(25);
    expect(discountedPOS[0].variants[0].price).toBe(7500);
    expect((discountedPOS[0].variants[0] as any).compareAt).toBe(10000);
    expect((discountedPOS[1] as any).hasOffer).toBeUndefined();
    expect(discountedPOS[1].variants[0].price).toBe(15000);
  });

  it('enforces product-specific scope and zero minSpend for PERCENTAGE_DISCOUNT rules, syncs POS/Storefront, and avoids double-discounting in cart evaluation', async () => {
    const todayStr = new Date().toISOString().split('T')[0];

    const res = await createOrUpdateRewardRuleAction({
      title: 'خصم 20% على سيروم غزل',
      rewardType: 'PERCENTAGE_DISCOUNT',
      channel: 'BOTH',
      targetScope: 'ALL_PRODUCTS', // even if passed, server enforces SPECIFIC_PRODUCTS
      targetProductIds: ['prod-1'],
      discountValue: 20,
      minSpendFils: 35000, // even if passed, server enforces 0 for PERCENTAGE_DISCOUNT
      spendCalculationBasis: 'ITEMS_BEFORE_DISCOUNT',
      includesShippingInThreshold: false,
      isStackable: false,
      priority: 5,
      totalUsageLimit: 100,
      endsAt: todayStr,
      isActive: true,
    });

    expect(res.success).toBe(true);
    expect(res.rules[0].targetScope).toBe('SPECIFIC_PRODUCTS');
    expect(res.rules[0].minSpendFils).toBe(0);
    expect(res.rules[0].totalUsageLimit).toBeUndefined();
    expect(res.rules[0].status).toBe('ACTIVE');
    expect(mockInvalidateLivePOSCatalog).toHaveBeenCalledTimes(1);

    // Cold-start load for both channels succeeds
    (globalThis as any).__ghazal_resilient_promotions = undefined;
    expect(await loadActivePromotions('STOREFRONT')).toHaveLength(1);
    expect(await loadActivePromotions('POS')).toHaveLength(1);

    // Cart evaluation should NOT double-discount product-targeted PERCENTAGE_DISCOUNT
    const evalRes = await evaluateCartRewardsAction({
      subtotalFils: 8000,
      shippingFeeFils: 2000,
      channel: 'ONLINE',
      items: [{ productId: 'prod-1', priceFils: 8000, quantity: 1 }],
    });
    expect(evalRes.discountAmountFils).toBe(0);

    // Toggling off pauses rule & removes from active promotions
    await toggleRewardRuleStatusAction(res.rules[0].id);
    (globalThis as any).__ghazal_resilient_promotions = undefined;
    expect(await loadActivePromotions('STOREFRONT')).toHaveLength(0);
    expect(await loadActivePromotions('POS')).toHaveLength(0);
  });

  it('removes unwanted fields from AdminRewardsClient create/edit modal UI', () => {
    const uiSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/admin/rewards/AdminRewardsClient.tsx'),
      'utf8'
    );

    expect(uiSource).not.toContain('خصم نقدي مباشر');
    expect(uiSource).not.toContain('خصم عام على كامل السلة');
    // The 4 fields must only render when formRewardType !== 'PERCENTAGE_DISCOUNT'
    expect(uiSource).toContain("formRewardType !== 'PERCENTAGE_DISCOUNT'");
    expect(uiSource).toContain('المنتجات المشمولة بالخصم (منتج معين أو عدة منتجات): *');
  });
});

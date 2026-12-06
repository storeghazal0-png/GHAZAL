import 'server-only';
import { prisma } from '@/lib/db';
import {
  PromotionRecord,
  buildPromotionsFromRewardRules,
  filterActivePromotions,
  getActivePromotions,
} from '@/lib/promotions';

/**
 * Loads authoritative active promotions for the requested channel directly from PostgreSQL
 * (`ghazal_reward_rules` + manual entries in `ghazal_promotions`), hydrating the in-memory
 * cache as well so cold-start workers and multi-isolate deployments never miss active offers.
 */
export async function loadActivePromotions(
  channel: 'STOREFRONT' | 'POS' = 'STOREFRONT'
): Promise<PromotionRecord[]> {
  try {
    const records = await prisma.siteSettings.findMany({
      where: { key: { in: ['ghazal_promotions', 'ghazal_reward_rules'] } },
    });

    const promoSetting = records.find((r) => r.key === 'ghazal_promotions');
    const rulesSetting = records.find((r) => r.key === 'ghazal_reward_rules');

    let manualPromos: PromotionRecord[] = [];
    if (promoSetting?.value) {
      try {
        const parsed = JSON.parse(promoSetting.value);
        if (Array.isArray(parsed)) {
          manualPromos = parsed.filter((p: any) => p && typeof p.id === 'string' && !p.id.startsWith('rew-promo-'));
        }
      } catch {}
    }

    let rewardPromos: PromotionRecord[] = [];
    if (rulesSetting?.value) {
      try {
        const parsedRules = JSON.parse(rulesSetting.value);
        if (Array.isArray(parsedRules)) {
          rewardPromos = buildPromotionsFromRewardRules(parsedRules);
          (globalThis as any).__ghazal_reward_rules = parsedRules;
        }
      } catch {}
    } else if (promoSetting?.value) {
      // Backward compatibility if only ghazal_promotions exists without ghazal_reward_rules
      try {
        const parsed = JSON.parse(promoSetting.value);
        if (Array.isArray(parsed)) {
          rewardPromos = parsed.filter((p: any) => p && typeof p.id === 'string' && p.id.startsWith('rew-promo-'));
        }
      } catch {}
    }

    const merged = [...manualPromos, ...rewardPromos];
    (globalThis as any).__ghazal_resilient_promotions = merged;

    return filterActivePromotions(merged, channel);
  } catch (err) {
    console.warn('loadActivePromotions DB lookup failed, falling back to memory:', err);
    return getActivePromotions(channel);
  }
}

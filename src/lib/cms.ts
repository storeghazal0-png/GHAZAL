import { prisma } from './db';

interface CachedItem {
  value: any;
  expiresAt: number;
}

const inMemoryCMS: Record<string, CachedItem> = (globalThis as any).__ghazal_cms_store || {};
(globalThis as any).__ghazal_cms_store = inMemoryCMS;

const CMS_CACHE_TTL_MS = 30_000; // 30 seconds memory TTL

export function invalidateCMSCache(key?: string) {
  if (key) {
    delete inMemoryCMS[key];
  } else {
    for (const k of Object.keys(inMemoryCMS)) {
      delete inMemoryCMS[k];
    }
  }
}

export async function getCMSContent<T = any>(
  key: string,
  defaultValue: T,
  options?: { bypassCache?: boolean }
): Promise<T> {
  const now = Date.now();
  const cached = inMemoryCMS[key];
  if (!options?.bypassCache && cached && cached.expiresAt > now) {
    return cached.value;
  }

  try {
    const setting = await prisma.siteSettings.findUnique({
      where: { key }
    });
    if (setting) {
      let parsed: any = setting.value;
      try {
        parsed = JSON.parse(setting.value);
      } catch {}
      // Merge object defaults gently so missing subfields stay populated
      const merged =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
        defaultValue && typeof defaultValue === 'object' && !Array.isArray(defaultValue)
          ? { ...defaultValue, ...parsed }
          : parsed;
      inMemoryCMS[key] = { value: merged, expiresAt: now + CMS_CACHE_TTL_MS };
      return merged as T;
    }

    // Seed DB once when key doesn't exist yet
    const seeded = await prisma.siteSettings.create({
      data: { key, value: JSON.stringify(defaultValue) }
    });
    const parsed = JSON.parse(seeded.value);
    inMemoryCMS[key] = { value: parsed, expiresAt: now + CMS_CACHE_TTL_MS };
    return parsed as T;
  } catch (e) {}

  if (!options?.bypassCache && cached) {
    return cached.value;
  }
  return defaultValue;
}

export async function updateCMSContent(key: string, value: any) {
  inMemoryCMS[key] = { value, expiresAt: Date.now() + CMS_CACHE_TTL_MS };
  try {
    return await prisma.siteSettings.upsert({
      where: { key },
      update: { value: JSON.stringify(value) },
      create: { key, value: JSON.stringify(value) }
    });
  } catch (e) {
    return { key, value: JSON.stringify(value) };
  }
}

// Server-side filtering and paging for the admin products list.

export const ADMIN_PRODUCTS_PAGE_SIZE = 20;

export type AdminChannelTab = 'all' | 'online' | 'pos' | 'shared';

export interface AdminProductsFilters {
  channel: AdminChannelTab;
  category: string; // category id or slug
  q: string;
  page: number;
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || '';

export function parseAdminProductsFilters(params: Record<string, string | string[] | undefined>): AdminProductsFilters {
  const channel = first(params.channel).toLowerCase();
  const page = Number.parseInt(first(params.page), 10);
  return {
    channel: channel === 'online' || channel === 'pos' || channel === 'shared' ? channel : 'all',
    category: first(params.category).trim(),
    q: first(params.q).trim().slice(0, 100),
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

export function buildAdminProductsWhere({ channel, category, q }: AdminProductsFilters) {
  const and: any[] = [];

  if (channel === 'online') and.push({ channel: 'ONLINE' });
  else if (channel === 'shared') and.push({ channel: 'SHARED' });
  else if (channel === 'pos') and.push({ OR: [{ channel: 'POS' }, { AND: [{ channel: '' }, { isVisible: false }] }] });

  if (category) and.push({ OR: [{ categoryId: category }, { category: { slug: category } }] });

  if (q) {
    const match = { contains: q, mode: 'insensitive' as const };
    and.push({
      OR: [
        { nameAr: match },
        { nameEn: match },
        { sku: match },
        { brand: { name: match } },
        { brand: { nameAr: match } },
        { variants: { some: { OR: [{ barcode: match }, { sku: match }, { colorName: match }, { shade: match }] } } },
      ],
    });
  }

  return and.length > 0 ? { AND: and } : {};
}

export function countAdminProductTabs(groups: { channel: string; isVisible: boolean; _count: { _all: number } }[]) {
  const counts = { all: 0, online: 0, pos: 0, shared: 0 };
  for (const group of groups) {
    const n = group._count._all;
    counts.all += n;
    if (group.channel === 'ONLINE') counts.online += n;
    else if (group.channel === 'SHARED') counts.shared += n;
    else if (group.channel === 'POS' || (!group.channel && !group.isVisible)) counts.pos += n;
  }
  return counts;
}

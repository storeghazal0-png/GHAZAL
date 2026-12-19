import React from 'react';
import { requireAuth } from '@/lib/dal';
import { prisma } from '@/lib/db';
import { AdminSidebar } from '@/components/AdminSidebar';
import { getGlobalSizePrices } from '@/actions/settings';
import { getProductCustomBadges } from '@/actions/products';
import { getSynchronizedCategories } from '@/actions/categories';
import { AdminProductsClient } from './AdminProductsClient';
import {
  ADMIN_PRODUCTS_PAGE_SIZE,
  buildAdminProductsWhere,
  countAdminProductTabs,
  parseAdminProductsFilters,
} from '@/lib/admin-products-query';
import { filsToDisplay } from '@/lib/money';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminProductsPage({
  searchParams
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAuth();
  const globalPrices = await getGlobalSizePrices();
  const sp = searchParams ? await searchParams : {};
  const filters = parseAdminProductsFilters(sp);
  const where = buildAdminProductsWhere(filters);

  let products: any[] = [];
  let categories: any[] = [];
  let totalFiltered = 0;
  let page = 1;
  let counts = { all: 0, online: 0, pos: 0, shared: 0 };

  try {
    const [filteredCount, groups] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.groupBy({ by: ['channel', 'isVisible'], _count: { _all: true } }),
    ]);
    totalFiltered = filteredCount;
    counts = countAdminProductTabs(groups);
    page = Math.min(filters.page, Math.max(1, Math.ceil(totalFiltered / ADMIN_PRODUCTS_PAGE_SIZE)));

    products = await prisma.product.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * ADMIN_PRODUCTS_PAGE_SIZE,
      take: ADMIN_PRODUCTS_PAGE_SIZE,
      select: {
        id: true,
        slug: true,
        nameAr: true,
        nameEn: true,
        sku: true,
        channel: true,
        isVisible: true,
        variantType: true,
        reviewReasons: true,
        category: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true, nameAr: true } },
        variants: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            size: true,
            shade: true,
            colorName: true,
            colorHex: true,
            price: true,
            costPrice: true,
            barcode: true,
            sku: true,
            isActive: true
          }
        },
        images: {
          where: { isMain: true },
          select: { url: true, isMain: true },
          take: 1
        }
      }
    });
    categories = await prisma.category.findMany({
      select: { id: true, name: true, channel: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
    });
  } catch (err) {
    console.warn('Prisma product query skipped:', err);
  }

  const customBadges = await getProductCustomBadges();

  products = products.map(p => ({
    ...p,
    tag: (p.reviewReasons?.startsWith('TAG:') ? p.reviewReasons.replace('TAG:', '') : null) || customBadges[p.id] || customBadges[p.slug] || p.tag || undefined
  }));

  if (categories.length === 0) {
    categories = await getSynchronizedCategories();
  }

  return (
    <div className="flex flex-col md:flex-row h-screen bg-[var(--color-ivory-100)] overflow-hidden" dir="rtl">
      <AdminSidebar employeeName={session.employee.name} roleName={session?.employee?.role?.name || "ADMIN"} />

      <main className="flex-1 overflow-y-auto p-4 md:p-8 font-sans w-full max-w-full">
        <AdminProductsClient 
          products={products} 
          globalPrices={globalPrices} 
          adminId={session.employee.id} 
          categories={categories}
          filters={{ ...filters, page }}
          totalFiltered={totalFiltered}
          counts={counts}
          pageSize={ADMIN_PRODUCTS_PAGE_SIZE}
        />
      </main>
    </div>
  );
}

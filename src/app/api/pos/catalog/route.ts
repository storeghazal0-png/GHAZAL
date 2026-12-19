import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getCurrentSession } from '@/lib/auth';
import { getEmployeePermissions } from '@/lib/dal';
import { isCashierRole } from '@/lib/roles';
import { checkRateLimit } from '@/lib/rate-limit';
import { applyPromotionsToPOSProducts } from '@/lib/promotions';
import { loadActivePromotions } from '@/lib/promotions-server';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

const deny = (error: string, status: number) =>
  NextResponse.json({ success: false, error }, { status, headers: NO_STORE });

export async function GET(_request: NextRequest) {
  try {
    // Signed-in POS staff only. The session is checked before anything is read.
    const session = await getCurrentSession();
    if (!session) return deny('Unauthorized', 401);

    const role = session.employee?.role?.name?.toUpperCase() || '';
    const isAdmin = role === 'ADMIN' || role === 'SUPER ADMIN';
    if (!isAdmin && !isCashierRole(session.employee?.role?.name)) {
      const permissions = await getEmployeePermissions(session.employeeId);
      if (!permissions.includes('pos:access')) return deny('Forbidden', 403);
    }

    if (!(await checkRateLimit(session.employeeId, 'api_pos_catalog', 30, 10))) {
      return deny('Too many requests', 429);
    }

    let products: any[] = [];
    try {
      products = await prisma.product.findMany({
        where: { channel: { in: ['POS', 'SHARED'] } },
        include: {
          variants: {
            where: { isActive: true },
            orderBy: { createdAt: 'asc' },
          },
          category: true,
          brand: true,
        },
        orderBy: { nameAr: 'asc' },
      });
    } catch {}

    const activePosPromos = await loadActivePromotions('POS');
    let finalProducts: any[] = applyPromotionsToPOSProducts(products, activePosPromos);

    // Cost prices are for admins only.
    if (!isAdmin) {
      finalProducts = finalProducts.map((product) => ({
        ...product,
        variants: (product.variants || []).map(({ costPrice: _costPrice, ...variant }: any) => variant),
      }));
    }

    return NextResponse.json(
      {
        success: true,
        shop: 'محل غزل للمكياج — عين الباشا',
        count: finalProducts.length,
        products: finalProducts,
      },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    console.error('POS catalog error:', err?.message || err);
    return deny('Error loading catalog', 500);
  }
}

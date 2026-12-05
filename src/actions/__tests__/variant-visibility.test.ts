import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRequirePermission = vi.fn();
const mockRevalidatePath = vi.fn();
const mockUpdateVariant = vi.fn();
const mockInvalidateLivePOSCatalog = vi.fn();
const mockInvalidateCatalogCaches = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidatePath: (...args: any[]) => mockRevalidatePath(...args),
}));
vi.mock('@/lib/dal', () => ({
  requirePermission: (...args: any[]) => mockRequirePermission(...args),
}));
vi.mock('@/actions/upload', () => ({
  uploadMedia: vi.fn(),
}));
vi.mock('@/actions/categories', () => ({
  getSynchronizedCategories: vi.fn(async () => []),
}));
vi.mock('@/actions/pos', () => ({
  invalidateLivePOSCatalog: (...args: any[]) => mockInvalidateLivePOSCatalog(...args),
}));
vi.mock('@/lib/cache-invalidation', () => ({
  invalidateCatalogCaches: (...args: any[]) => mockInvalidateCatalogCaches(...args),
}));
vi.mock('@/lib/db', () => ({
  prisma: {
    productVariant: {
      update: (...args: any[]) => mockUpdateVariant(...args),
    },
  },
}));

import { toggleProductVariantVisibilityAction } from '@/actions/products';

describe('Product Variant (Scent / Option) Visibility Toggle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequirePermission.mockResolvedValue({ employeeId: 'emp-1' });
    mockInvalidateLivePOSCatalog.mockResolvedValue(undefined);
    mockInvalidateCatalogCaches.mockResolvedValue(undefined);
  });

  it('persists hiding a single scent variant in DB and invalidates storefront & POS caches', async () => {
    mockUpdateVariant.mockResolvedValue({
      id: 'var-lavender',
      productId: 'prod-perfume-1',
      isActive: false,
      product: { id: 'prod-perfume-1', slug: 'ghazal-body-mist' },
    });

    const result = await toggleProductVariantVisibilityAction('var-lavender', false);

    expect(mockRequirePermission).toHaveBeenCalledWith('manage:products');
    expect(mockUpdateVariant).toHaveBeenCalledWith({
      where: { id: 'var-lavender' },
      data: { isActive: false },
      select: {
        id: true,
        productId: true,
        isActive: true,
        product: { select: { id: true, slug: true } },
      },
    });
    expect(mockInvalidateLivePOSCatalog).toHaveBeenCalledTimes(1);
    expect(mockInvalidateCatalogCaches).toHaveBeenCalledTimes(1);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/products');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/products/prod-perfume-1');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/pos/cashier');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/ar/products/ghazal-body-mist');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/en/products/ghazal-body-mist');
    expect(result).toEqual({
      success: true,
      variantId: 'var-lavender',
      productId: 'prod-perfume-1',
      isActive: false,
    });
  });

  it('persists re-enabling a hidden variant in DB', async () => {
    mockUpdateVariant.mockResolvedValue({
      id: 'var-lavender',
      productId: 'prod-perfume-1',
      isActive: true,
      product: { id: 'prod-perfume-1', slug: 'ghazal-body-mist' },
    });

    const result = await toggleProductVariantVisibilityAction('var-lavender', true);

    expect(mockUpdateVariant).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'var-lavender' },
        data: { isActive: true },
      })
    );
    expect(result).toEqual({
      success: true,
      variantId: 'var-lavender',
      productId: 'prod-perfume-1',
      isActive: true,
    });
  });

  it('returns an error when variantId is empty without calling DB', async () => {
    const result = await toggleProductVariantVisibilityAction('   ', false);

    expect(mockUpdateVariant).not.toHaveBeenCalled();
    expect(result.success).toBe(false);
  });

  it('returns an error when DB update fails instead of silently succeeding', async () => {
    mockUpdateVariant.mockRejectedValue(new Error('DB connection error'));

    const result = await toggleProductVariantVisibilityAction('var-lavender', false);

    expect(result).toEqual({
      success: false,
      error: 'DB connection error',
    });
  });

  it('returns an error when permission check fails', async () => {
    mockRequirePermission.mockRejectedValue(new Error('Forbidden'));

    const result = await toggleProductVariantVisibilityAction('var-lavender', false);

    expect(mockUpdateVariant).not.toHaveBeenCalled();
    expect(result).toEqual({
      success: false,
      error: 'Forbidden',
    });
  });
});

// Writes a corrected unit cost onto past sales and orders. Only `costPrice` is
// ever written: selling prices and invoice totals are never touched.

export interface CostTargetVariant {
  id: string;
  sku: string;
  barcode?: string | null;
  costPrice?: number | null;
  product?: { sku?: string | null; nameAr?: string | null } | null;
}

/**
 * Quick/custom POS sales are stored against an arbitrary variant to satisfy the
 * foreign key, so a line only counts if it also identifies as this product.
 */
export function lineBelongsToVariant(line: { sku?: string | null; name?: string | null }, variant: CostTargetVariant): boolean {
  const codes = [variant.sku, variant.barcode, variant.product?.sku].filter(Boolean);
  return codes.includes(line.sku || '') || (!!variant.product?.nameAr && line.name === variant.product.nameAr);
}

export async function applyCostToPastSales(
  tx: any,
  variant: CostTargetVariant,
  costFils: number,
  employeeId: string | null
): Promise<{ saleLines: number; orderLines: number }> {
  const select = { id: true, sku: true, name: true, costPrice: true };
  // One at a time: a transaction runs on a single connection.
  const saleItems = await tx.saleItem.findMany({ where: { variantId: variant.id }, select });
  const orderItems = await tx.orderItem.findMany({ where: { variantId: variant.id }, select });
  const pick = (list: any[]) => list.filter((l) => lineBelongsToVariant(l, variant) && l.costPrice !== costFils);
  const sales = pick(saleItems);
  const orders = pick(orderItems);

  if (sales.length) {
    await tx.saleItem.updateMany({ where: { id: { in: sales.map((l) => l.id) } }, data: { costPrice: costFils } });
  }
  if (orders.length) {
    await tx.orderItem.updateMany({ where: { id: { in: orders.map((l) => l.id) } }, data: { costPrice: costFils } });
  }

  await tx.auditLog.create({
    data: {
      employeeId,
      action: 'COST_UPDATED_RETROACTIVE',
      entityType: 'ProductVariant',
      entityId: variant.id,
      details: JSON.stringify({
        sku: variant.sku,
        previousCostFils: variant.costPrice ?? null,
        newCostFils: costFils,
        // Previous values per line, so a mistaken edit can be traced back.
        saleLines: sales.map((l) => [l.id, l.costPrice]),
        orderLines: orders.map((l) => [l.id, l.costPrice]),
      }),
    },
  });

  return { saleLines: sales.length, orderLines: orders.length };
}

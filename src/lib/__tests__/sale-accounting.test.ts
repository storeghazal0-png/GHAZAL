import { describe, it, expect } from 'vitest';
import {
  outstandingDebt,
  planReturn,
  remainingLines,
  saleCashFlow,
  saleProfitLines,
  splitRefund,
  summarizeProfit,
  summarizeSale,
  SaleLike,
} from '../sale-accounting';
import { lineBelongsToVariant } from '../retro-cost';

// 2 × 10.000 (cost 4.000) + 1 × 5.000 (cost 2.000), 2.500 invoice discount, paid cash.
function sale(overrides: Partial<SaleLike> = {}): SaleLike {
  return {
    total: 22500,
    discount: 2500,
    tax: 0,
    status: 'COMPLETED',
    items: [
      { variantId: 'a', quantity: 2, unitPrice: 10000, total: 20000, costPrice: 4000, name: 'أ' },
      { variantId: 'b', quantity: 1, unitPrice: 5000, total: 5000, costPrice: 2000, name: 'ب' },
    ],
    returns: [],
    payments: [{ method: 'CASH' }],
    invoice: { cashAppliedFils: 22500, cardAppliedFils: 0 },
    ...overrides,
  };
}

const profitOf = (s: SaleLike) => saleProfitLines(s).reduce((acc, l) => acc + l.revenueFils - l.costFils, 0);

const afterReturn = (s: SaleLike, items: { variantId: string; quantity: number }[], method = 'CASH'): SaleLike => {
  const plan = planReturn(s, items);
  if (plan.error !== undefined) throw new Error(plan.error);
  return { ...s, returns: [...(s.returns || []), { totalAmount: plan.totalFils, refundMethod: method, items: plan.items }] };
};

describe('profit after a retroactive cost change', () => {
  it('follows the new cost while revenue stays the same', () => {
    expect(profitOf(sale())).toBe(22500 - 10000);
    const corrected = sale();
    corrected.items[0].costPrice = 7000;
    expect(profitOf(corrected)).toBe(22500 - 16000);
    expect(summarizeSale(corrected).netTotalFils).toBe(22500);
  });

  it('flags revenue that has no cost instead of guessing one', () => {
    const s = sale();
    s.items[1].costPrice = null;
    const lines = saleProfitLines(s);
    expect(lines[1].costFils).toBe(0);
    expect(lines[1].uncostedRevenueFils).toBe(lines[1].revenueFils);
  });

  it('only touches lines that really are this product (not quick sales parked on it)', () => {
    const variant = { id: 'a', sku: 'SKU-A', barcode: '111', product: { sku: 'P-A', nameAr: 'أحمر شفاه' } };
    expect(lineBelongsToVariant({ sku: '111', name: 'x' }, variant)).toBe(true);
    expect(lineBelongsToVariant({ sku: 'OLD', name: 'أحمر شفاه' }, variant)).toBe(true);
    expect(lineBelongsToVariant({ sku: 'POS', name: 'صنف سريع' }, variant)).toBe(false);
  });
});

describe('returns', () => {
  it('refunds what was actually paid, net of the invoice discount', () => {
    const plan = planReturn(sale(), [{ variantId: 'a', quantity: 1 }]);
    expect(plan).toMatchObject({ totalFils: 9000, completesReturn: false });
  });

  it('full return empties the sale: no revenue, no profit, drawer back to zero', () => {
    const returned = afterReturn(sale(), [{ variantId: 'a', quantity: 2 }, { variantId: 'b', quantity: 1 }]);
    expect(summarizeSale(returned)).toMatchObject({ isFullyReturned: true, netTotalFils: 0, refundedFils: 22500 });
    expect(profitOf(returned)).toBe(0);
    const flow = saleCashFlow(returned);
    expect(flow.cashInFils - flow.cashRefundFils).toBe(0); // refund is deducted once, not twice
  });

  it('two partial returns add up exactly to the paid total', () => {
    const first = afterReturn(sale(), [{ variantId: 'a', quantity: 1 }]);
    expect(summarizeSale(first)).toMatchObject({ isPartiallyReturned: true, netTotalFils: 13500 });
    expect(remainingLines(first).map((l) => l.quantity)).toEqual([1, 1]);
    expect(profitOf(first)).toBe(13500 - 6000);
    const second = afterReturn(first, [{ variantId: 'a', quantity: 1 }, { variantId: 'b', quantity: 1 }]);
    expect(summarizeSale(second).refundedFils).toBe(22500);
    expect(planReturn(second, [{ variantId: 'b', quantity: 1 }]).error).toBeDefined();
  });

  it('rejects returning more than is left', () => {
    const first = afterReturn(sale(), [{ variantId: 'a', quantity: 2 }]);
    expect(planReturn(first, [{ variantId: 'a', quantity: 1 }]).error).toBeDefined();
    expect(planReturn(sale(), [{ variantId: 'a', quantity: 3 }]).error).toBeDefined();
    expect(planReturn(sale(), [{ variantId: 'zzz', quantity: 1 }]).error).toBeDefined();
  });

  it('a card refund does not take cash out of the drawer', () => {
    const returned = afterReturn(sale(), [{ variantId: 'b', quantity: 1 }], 'CARD');
    expect(saleCashFlow(returned).cashRefundFils).toBe(0);
  });

  it('does not subtract twice from invoices modified by the old code', () => {
    // Old behaviour: returned quantity already removed from SaleItem, sale.total untouched.
    const legacy = sale({
      total: 25000,
      discount: 0,
      items: [{ variantId: 'a', quantity: 1, unitPrice: 10000, total: 10000, costPrice: 4000 }, { variantId: 'b', quantity: 1, unitPrice: 5000, total: 5000, costPrice: 2000 }],
      returns: [{ totalAmount: 10000, refundMethod: 'CASH', items: [{ variantId: 'a', quantity: 1, amount: 10000 }] }],
    });
    expect(remainingLines(legacy).map((l) => l.quantity)).toEqual([1, 1]);
    expect(summarizeSale(legacy).netTotalFils).toBe(15000);
  });

  it('recognises a sale the old code left COMPLETED after a full return', () => {
    const legacy = sale({
      total: 5000,
      discount: 0,
      items: [{ variantId: 'b', quantity: 1, unitPrice: 5000, total: 5000 }],
      returns: [{ totalAmount: 5000, refundMethod: 'CASH', items: [{ variantId: 'b', quantity: 1, amount: 5000 }] }],
    });
    expect(summarizeSale(legacy)).toMatchObject({ isFullyReturned: true, netTotalFils: 0 });
  });
});

describe('returns on unpaid (آجل) invoices', () => {
  const credit = sale({ payments: [{ method: 'CREDIT' }], invoice: { cashAppliedFils: 0, cardAppliedFils: 0 } });

  it('cancels debt and hands back no cash', () => {
    expect(splitRefund(credit, 9000, 'CASH')).toEqual([{ method: 'CREDIT', amount: 9000 }]);
    expect(outstandingDebt({ ...credit, returns: [{ totalAmount: 9000, refundMethod: 'CREDIT' }] })).toBe(13500);
  });

  it('pays back only the part already collected', () => {
    const partlyPaid = { ...credit, invoice: { cashAppliedFils: 20000, cardAppliedFils: 0 } };
    expect(splitRefund(partlyPaid, 9000, 'CASH')).toEqual([
      { method: 'CREDIT', amount: 2500 },
      { method: 'CASH', amount: 6500 },
    ]);
  });
});

describe('profit report', () => {
  it('filters by day and totals per channel and category', () => {
    const line = { variantId: 'a', name: 'أ', quantity: 1, revenueFils: 1000, costFils: 400, uncostedRevenueFils: 0, category: 'مكياج' };
    const summary = summarizeProfit(
      [
        { id: '1', channel: 'POS', day: '2026-12-01', lines: [line] },
        { id: '2', channel: 'ONLINE', day: '2026-12-08', lines: [line] },
        { id: '3', channel: 'POS', day: '2026-12-08', lines: [] },
      ],
      { from: '2026-12-05' }
    );
    expect(summary.all).toMatchObject({ count: 1, revenueFils: 1000, grossProfitFils: 600 });
    expect(summary.pos.count).toBe(0);
    expect(summary.categories[0]).toMatchObject({ name: 'مكياج', units: 1 });
  });
});

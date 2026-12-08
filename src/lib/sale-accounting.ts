// Pure accounting rules for sales, returns, cash and profit. No I/O.
//
// A sale is never rewritten by a return: SaleItem / Sale.total keep what was sold,
// Return rows record what came back, and every "net" figure is derived here.

export interface SaleLineLike {
  variantId: string;
  quantity: number;
  unitPrice: number;
  total: number;
  costPrice?: number | null;
  sku?: string | null;
  name?: string | null;
  size?: string | null;
}

export interface ReturnLike {
  totalAmount: number;
  refundMethod?: string | null;
  items?: { variantId: string; quantity: number; amount: number }[];
}

export interface SaleLike {
  total: number;
  discount?: number | null;
  tax?: number | null;
  status?: string | null;
  items: SaleLineLike[];
  returns?: ReturnLike[];
  payments?: { method: string }[];
  invoice?: {
    taxModeSnapshot?: string | null;
    cashAppliedFils?: number | null;
    cardAppliedFils?: number | null;
  } | null;
}

const sum = <T>(list: T[], pick: (item: T) => number) => list.reduce((acc, it) => acc + (pick(it) || 0), 0);

/** Sum of the line totals as originally sold (before the invoice-level discount). */
function originalLinesTotal(sale: SaleLike): number {
  const exclusiveTax = sale.invoice?.taxModeSnapshot === 'EXCLUSIVE' ? sale.tax || 0 : 0;
  return sale.total - exclusiveTax + (sale.discount || 0);
}

/**
 * Older returns ("تعديل الفاتورة") removed the returned quantities from SaleItem
 * itself; those must not be subtracted a second time.
 */
function linesAlreadyReduced(sale: SaleLike): boolean {
  const returns = sale.returns || [];
  if (returns.length === 0) return false;
  const current = sum(sale.items, (i) => i.total);
  const original = originalLinesTotal(sale);
  const returnedValue = sum(returns, (r) => sum(r.items || [], (i) => i.amount));
  return current < original - 1 && current + returnedValue <= original + 1;
}

/** Lines with the quantity the customer still holds. */
export function remainingLines<T extends SaleLineLike>(sale: SaleLike & { items: T[] }): (T & { originalQuantity: number })[] {
  const toDeduct = new Map<string, number>();
  if (!linesAlreadyReduced(sale)) {
    for (const ret of sale.returns || []) {
      for (const item of ret.items || []) {
        toDeduct.set(item.variantId, (toDeduct.get(item.variantId) || 0) + item.quantity);
      }
    }
  }
  return (sale.items as T[]).map((line) => {
    const taken = Math.min(line.quantity, toDeduct.get(line.variantId) || 0);
    toDeduct.set(line.variantId, (toDeduct.get(line.variantId) || 0) - taken);
    const quantity = line.quantity - taken;
    return { ...line, originalQuantity: line.quantity, quantity, total: taken ? line.unitPrice * quantity : line.total };
  });
}

export interface SaleSummary {
  refundedFils: number;
  netTotalFils: number;
  isFullyReturned: boolean;
  isPartiallyReturned: boolean;
}

export function summarizeSale(sale: SaleLike): SaleSummary {
  const returns = sale.returns || [];
  const refundedFils = sum(returns, (r) => r.totalAmount);
  const nothingLeft = returns.length > 0 && remainingLines(sale).every((l) => l.quantity === 0);
  const isFullyReturned = sale.status === 'REFUNDED' || nothingLeft;
  const voided = sale.status === 'VOIDED';
  return {
    refundedFils,
    netTotalFils: isFullyReturned || voided ? 0 : Math.max(0, sale.total - refundedFils),
    isFullyReturned,
    isPartiallyReturned: !isFullyReturned && returns.length > 0,
  };
}

/** What the customer actually paid per unit, after the invoice discount. */
export function paidUnitPrice(sale: SaleLike, unitPrice: number): number {
  const original = originalLinesTotal(sale);
  return original > 0 ? Math.round((unitPrice * sale.total) / original) : unitPrice;
}

export type ReturnPlan =
  | { error: string }
  | {
      error?: undefined;
      items: { variantId: string; quantity: number; amount: number; name: string; unitPrice: number }[];
      totalFils: number;
      completesReturn: boolean;
    };

/** Validates a return request and prices it at what was actually paid. */
export function planReturn(sale: SaleLike, requested: { variantId: string; quantity: number }[]): ReturnPlan {
  const summary = summarizeSale(sale);
  if (summary.isFullyReturned) {
    return { error: 'تم إرجاع الفاتورة (هذه الفاتورة مستردة بالكامل مسبقاً)' };
  }

  const lines = remainingLines(sale).map((l) => ({ ...l }));
  const original = originalLinesTotal(sale);
  const factor = original > 0 ? sale.total / original : 1;
  const wanted = new Map<string, number>();
  for (const r of requested) {
    if (!Number.isInteger(r.quantity) || r.quantity <= 0) return { error: 'كمية الإرجاع غير صحيحة' };
    wanted.set(r.variantId, (wanted.get(r.variantId) || 0) + r.quantity);
  }

  const items: { variantId: string; quantity: number; amount: number; name: string; unitPrice: number }[] = [];
  for (const [variantId, quantity] of wanted) {
    const matching = lines.filter((l) => l.variantId === variantId);
    if (matching.length === 0) return { error: 'أحد الأصناف غير موجود في الفاتورة الأصلية' };
    const available = sum(matching, (l) => l.quantity);
    const name = matching[0].name || 'الصنف';
    if (available <= 0) return { error: `تم إرجاع الفاتورة (الصنف ${name} مسترد بالكامل مسبقاً)` };
    if (quantity > available) {
      return { error: `الكمية المرتجعة للصنف (${name}) تتجاوز الكمية المتبقية المتاحة للإرجاع (${available})` };
    }
    let left = quantity;
    let value = 0;
    for (const line of matching) {
      const take = Math.min(left, line.quantity);
      value += line.unitPrice * take;
      line.quantity -= take;
      left -= take;
    }
    items.push({ variantId, quantity, amount: Math.round(value * factor), name, unitPrice: matching[0].unitPrice });
  }

  const completesReturn = lines.every((l) => l.quantity === 0);
  const refundable = Math.max(0, sale.total - summary.refundedFils);
  let totalFils = Math.min(refundable, sum(items, (i) => i.amount));
  // The last return takes whatever is left so rounding never leaves a few fils behind.
  if (completesReturn) totalFils = refundable;
  items[items.length - 1].amount += totalFils - sum(items, (i) => i.amount);

  return { items, totalFils, completesReturn };
}

/** Unpaid amount of an on-account (آجل) sale. */
export function outstandingDebt(sale: Pick<SaleLike, 'total' | 'invoice' | 'returns'>): number {
  const paid = (sale.invoice?.cashAppliedFils || 0) + (sale.invoice?.cardAppliedFils || 0);
  const writtenOff = sum((sale.returns || []).filter((r) => r.refundMethod === 'CREDIT'), (r) => r.totalAmount);
  return Math.max(0, sale.total - writtenOff - paid);
}

/**
 * A return on an unpaid sale first cancels the debt; only money the customer
 * really paid goes back out of the drawer.
 */
export function splitRefund(sale: SaleLike, valueFils: number, method: string): { method: string; amount: number }[] {
  const isCredit = (sale.payments || []).some((p) => p.method === 'CREDIT');
  const debtPart = isCredit ? Math.min(valueFils, outstandingDebt(sale)) : 0;
  const parts = [
    { method: 'CREDIT', amount: debtPart },
    { method, amount: valueFils - debtPart },
  ].filter((p) => p.amount > 0);
  return parts.length ? parts : [{ method, amount: 0 }];
}

/** Cash that entered and left the drawer because of this sale. */
export function saleCashFlow(sale: SaleLike): { cashInFils: number; cashRefundFils: number } {
  const cashInFils = sale.invoice
    ? sale.invoice.cashAppliedFils || 0
    : sale.payments?.[0]?.method === 'CASH' ? sale.total : 0;
  const cashRefundFils = sum((sale.returns || []).filter((r) => (r.refundMethod || 'CASH') === 'CASH'), (r) => r.totalAmount);
  return { cashInFils, cashRefundFils };
}

export interface ProfitLine {
  variantId: string;
  name: string;
  quantity: number;
  revenueFils: number;
  costFils: number;
  /** Revenue of units that have no cost recorded (profit is overstated by their cost). */
  uncostedRevenueFils: number;
}

/** Spreads the net amount collected over the units still sold and applies their cost. */
export function profitLines(lines: SaleLineLike[], netTotalFils: number): ProfitLine[] {
  const held = lines.filter((l) => l.quantity > 0);
  const base = sum(held, (l) => l.total);
  let allocated = 0;
  return held.map((line, idx) => {
    const revenueFils = idx === held.length - 1
      ? netTotalFils - allocated
      : base > 0 ? Math.round((netTotalFils * line.total) / base) : 0;
    allocated += revenueFils;
    const hasCost = (line.costPrice || 0) > 0;
    return {
      variantId: line.variantId,
      name: line.name || '',
      quantity: line.quantity,
      revenueFils,
      costFils: hasCost ? (line.costPrice as number) * line.quantity : 0,
      uncostedRevenueFils: hasCost ? 0 : revenueFils,
    };
  });
}

export function saleProfitLines(sale: SaleLike): ProfitLine[] {
  const { netTotalFils } = summarizeSale(sale);
  return netTotalFils > 0 || sale.total === 0 ? profitLines(remainingLines(sale), netTotalFils) : [];
}

export interface ProfitRecord {
  id: string;
  channel: 'POS' | 'ONLINE';
  /** Jordan calendar day, YYYY-MM-DD */
  day: string;
  lines: (ProfitLine & { category: string })[];
}

export interface ProfitTotals {
  count: number;
  units: number;
  revenueFils: number;
  costFils: number;
  grossProfitFils: number;
  uncostedRevenueFils: number;
}

const emptyTotals = (): ProfitTotals => ({ count: 0, units: 0, revenueFils: 0, costFils: 0, grossProfitFils: 0, uncostedRevenueFils: 0 });

function addLine(t: ProfitTotals, line: ProfitLine) {
  t.units += line.quantity;
  t.revenueFils += line.revenueFils;
  t.costFils += line.costFils;
  t.grossProfitFils += line.revenueFils - line.costFils;
  t.uncostedRevenueFils += line.uncostedRevenueFils;
}

export function summarizeProfit(records: ProfitRecord[], filter: { from?: string; to?: string } = {}) {
  const pos = emptyTotals();
  const online = emptyTotals();
  const all = emptyTotals();
  const categories = new Map<string, ProfitTotals & { names: Map<string, number> }>();

  for (const record of records) {
    if (filter.from && record.day < filter.from) continue;
    if (filter.to && record.day > filter.to) continue;
    if (record.lines.length === 0) continue;
    const channel = record.channel === 'POS' ? pos : online;
    channel.count += 1;
    all.count += 1;
    for (const line of record.lines) {
      addLine(channel, line);
      addLine(all, line);
      let category = categories.get(line.category);
      if (!category) {
        category = { ...emptyTotals(), names: new Map() };
        categories.set(line.category, category);
      }
      addLine(category, line);
      category.names.set(line.name, (category.names.get(line.name) || 0) + line.quantity);
    }
  }

  return {
    pos,
    online,
    all,
    categories: Array.from(categories.entries())
      .map(([name, { names, ...totals }]) => ({
        name,
        ...totals,
        topItems: Array.from(names.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n),
      }))
      .sort((a, b) => b.revenueFils - a.revenueFils),
  };
}

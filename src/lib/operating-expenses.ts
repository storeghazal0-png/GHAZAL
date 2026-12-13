import { formatJordanDate } from '@/lib/date';

/**
 * Operating expenses live in one SiteSettings key ('ghazal_operating_expenses') but are
 * written in two shapes: settlements writes `date`/`notes`/`recordedBy`, finance (and the
 * cashier screen) writes `createdAt`/`description`/`employeeName`. Readers of either side
 * must get every field, or a single record from the other side crashes the admin pages.
 */
export function normalizeOperatingExpense<T = any>(raw: any): T {
  const e = raw && typeof raw === 'object' ? raw : {};
  const createdAt = typeof e.createdAt === 'string' && e.createdAt
    ? e.createdAt
    : typeof e.date === 'string' && e.date
      ? new Date(`${e.date.slice(0, 10)}T12:00:00+03:00`).toISOString()
      : new Date(0).toISOString();
  const date = typeof e.date === 'string' && e.date ? e.date : formatJordanDate(createdAt);
  const text = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const description = text(e.description ?? e.notes);
  const person = text(e.recordedBy ?? e.employeeName);
  return {
    ...e,
    id: text(e.id) || `exp-${createdAt}`,
    expenseNumber: text(e.expenseNumber ?? e.id),
    category: text(e.category) || 'أخرى',
    amountFils: Number(e.amountFils) || 0,
    beneficiary: text(e.beneficiary),
    paymentMethod: e.paymentMethod || 'CASH',
    paymentStatus: e.paymentStatus || 'PAID',
    paidFromDrawer: e.paidFromDrawer ?? e.paymentMethod === 'CASH',
    date,
    createdAt,
    notes: text(e.notes ?? e.description),
    description,
    recordedBy: person,
    employeeName: person,
    employeeId: text(e.employeeId),
  } as T;
}

export function normalizeOperatingExpenses<T = any>(list: unknown): T[] {
  return Array.isArray(list) ? list.filter((x) => x && typeof x === 'object').map((x) => normalizeOperatingExpense<T>(x)) : [];
}

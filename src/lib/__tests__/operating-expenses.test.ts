import { describe, expect, it } from 'vitest';
import { normalizeOperatingExpenses } from '@/lib/operating-expenses';

describe('operating expenses read from either writer', () => {
  const fromFinance = {
    id: 'exp-1', expenseNumber: 'EXP-000001', category: 'ضيافة', amountFils: 2500, beneficiary: 'بقالة',
    description: 'قهوة', paymentMethod: 'CASH', paidFromDrawer: true, employeeId: 'e1', employeeName: 'سارة',
    createdAt: '2026-12-12T22:30:00.000Z',
  };
  const fromSettlements = {
    id: 'exp-2', expenseNumber: 'CSH-EXP-1', category: 'تغليف', amountFils: 1000, beneficiary: '',
    paymentMethod: 'CASH', paymentStatus: 'PAID', date: '2026-12-11', recordedBy: 'سارة', notes: 'أكياس',
  };

  it('gives every record the fields the admin settlements and finance screens sort and search on', () => {
    const [a, b] = normalizeOperatingExpenses<any>([fromFinance, fromSettlements]);
    // finance writes createdAt only; the Jordan day (UTC+3) is the next day here
    expect(a).toMatchObject({ date: '2026-12-13', notes: 'قهوة', recordedBy: 'سارة', paymentStatus: 'PAID' });
    expect(b).toMatchObject({ description: 'أكياس', employeeName: 'سارة', paidFromDrawer: true });
    expect(typeof b.createdAt).toBe('string');
    const sorted = [a, b].sort((x, y) => y.date.localeCompare(x.date));
    expect(sorted.map((e) => e.id)).toEqual(['exp-1', 'exp-2']);
  });

  it('survives broken entries instead of crashing the page', () => {
    const list = normalizeOperatingExpenses<any>([null, 'x', {}, { amountFils: '1500' }]);
    expect(list).toHaveLength(2);
    expect(list[1].amountFils).toBe(1500);
    expect(list.every((e) => typeof e.date === 'string' && typeof e.expenseNumber === 'string')).toBe(true);
  });
});

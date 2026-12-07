// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAccountingResetToLocalLedger } from '@/lib/pos-offline-db';

const RESET_AT = '2026-12-07T18:00:00.000Z';

describe('applyAccountingResetToLocalLedger', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('ghazal_pos_sales_history', JSON.stringify([
      { id: 'old-sale', createdAt: '2026-12-07T10:00:00.000Z' },
      { id: 'new-sale', createdAt: '2026-12-07T19:00:00.000Z' },
    ]));
    localStorage.setItem('ghazal_pos_offline_queue', JSON.stringify([
      { id: 'old-pending', createdAt: '2026-12-07T17:59:59.000Z' },
      { id: 'new-pending', createdAt: '2026-12-07T18:30:00.000Z' },
    ]));
  });

  it('removes cached invoices and pending sales from before the reset, keeping newer ones', async () => {
    const removed = await applyAccountingResetToLocalLedger(RESET_AT);

    expect(removed).toBe(2);
    expect(JSON.parse(localStorage.getItem('ghazal_pos_sales_history')!).map((s: any) => s.id)).toEqual(['new-sale']);
    expect(JSON.parse(localStorage.getItem('ghazal_pos_offline_queue')!).map((s: any) => s.id)).toEqual(['new-pending']);
  });

  it('applies each reset only once and ignores missing or invalid reset times', async () => {
    expect(await applyAccountingResetToLocalLedger(null)).toBeNull();
    expect(await applyAccountingResetToLocalLedger('not-a-date')).toBeNull();

    await applyAccountingResetToLocalLedger(RESET_AT);
    localStorage.setItem('ghazal_pos_sales_history', JSON.stringify([
      { id: 'late-cached', createdAt: '2026-12-07T10:00:00.000Z' },
    ]));

    expect(await applyAccountingResetToLocalLedger(RESET_AT)).toBeNull();
    expect(JSON.parse(localStorage.getItem('ghazal_pos_sales_history')!)).toHaveLength(1);
  });
});

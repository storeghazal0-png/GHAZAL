import { afterEach, describe, expect, it, vi } from 'vitest';
import { removeDeletedSalesFromLocalLedger } from '@/lib/pos-offline-db';

function fakeStorage(data: Record<string, unknown[]>) {
  const store = new Map(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)]));
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  return (k: string) => JSON.parse(store.get(k)!);
}

afterEach(() => vi.unstubAllGlobals());

describe('removeDeletedSalesFromLocalLedger', () => {
  it('drops only the deleted invoices and keeps sales waiting to upload', async () => {
    const read = fakeStorage({
      ghazal_pos_sales_history: [
        { id: 's1', reference: 'POS-A' },
        { saleId: 'OFF-KEY', reference: 'OFF-123', serverReference: 'POS-B' },
        { id: 's3', reference: 'POS-C' },
      ],
      ghazal_pos_offline_queue: [{ id: 'OFF-PENDING', createdAt: '2020-01-01T00:00:00Z' }],
    });
    await removeDeletedSalesFromLocalLedger(['POS-A', 'POS-B']);
    expect(read('ghazal_pos_sales_history')).toEqual([{ id: 's3', reference: 'POS-C' }]);
    expect(read('ghazal_pos_offline_queue')).toHaveLength(1);
  });
});

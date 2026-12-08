import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/actions/settlements', () => ({}));
vi.mock('@/actions/admin-accounting', () => ({}));
vi.mock('@/actions/pos', () => ({}));
vi.mock('@/components/finance/FinancialSettlementsHub', () => ({ default: () => null }));
vi.mock('@/components/ResetAccountsButton', () => ({ ResetAccountsButton: () => null }));
vi.mock('@/app/admin/reports/AdminReportsClient', () => ({ default: () => null }));

import AdminSettlementsClient from '../AdminSettlementsClient';

const initialData: any = {
  channelFilter: 'ALL',
  kpis: { cashSalesTotalFils: 20000, onlineSalesTotalFils: 0, deliveryReceivableFils: 0, cashExpensesTotalFils: 0, totalStockCostFils: 0, reorderNeededCount: 0, openVariancesFils: 0, drawerCashInFils: 30000, drawerCashRefundsFils: 10000 },
  inventory: [], cashSales: [], onlineOrders: [], deliveryOrders: [], preparedOrders: [], courierBatches: [], courierCompanies: [],
  cashExpenses: [], auditSessions: [], goodsMovements: [], cashDrawerSettlements: [], bankSettlements: [], purchaseInvoices: [], operatingExpenses: [],
  invoices: [{ id: 'n1', number: '1000', source: 'POS', customerName: 'زبونة', cashierName: 'كاشير', grossTotalFils: 0, originalTotalFils: 10000, refundedFils: 10000, isRefunded: true, date: '2026-12-09 10:00' }],
  deliverySettlement: { deliveryFeesDeductibleFils: 0, remittances: [] },
  pnlReport: { grossSalesFils: 20000, cogsFils: 6000, grossProfitFils: 14000, operatingExpensesFils: 0, netOperatingProfitFils: 14000, inventoryCostValuationFils: 0 },
};

const profitData = {
  records: [{ id: 's1', channel: 'POS' as const, day: '2000-01-01', lines: [{ variantId: 'v', name: 'أحمر شفاه', category: 'مكياج', quantity: 2, revenueFils: 20000, costFils: 6000, uncostedRevenueFils: 0 }] }],
  variants: [{ variantId: 'v', name: 'أحمر شفاه', detail: '', sku: 'V1', priceFils: 10000, costFils: 3000, soldQuantity: 2, mismatchedQuantity: 0 }],
};

const render = (tab: string, isAdmin: boolean) =>
  renderToStaticMarkup(
    <AdminSettlementsClient
      initialData={initialData}
      currentUserRole={isAdmin ? 'ADMIN' : 'ACCOUNTANT'}
      initialQueryParam={tab}
      profitData={isAdmin ? profitData : undefined}
      isAdmin={isAdmin}
    />
  );

describe('settlements page tabs', () => {
  it('shows the delete button and the returned amount on invoices, for admins only', () => {
    const html = render('invoices', true);
    expect(html).toContain('حذف الفاتورة نهائياً');
    expect(html).toContain('مرتجع بالكامل');
    expect(render('invoices', false)).not.toContain('حذف الفاتورة نهائياً');
  });

  it('renders the profit tab with the cost editor, even for an empty period', () => {
    const html = render('pnl', true);
    expect(html).toContain('تعديل تكلفة الأصناف بأثر رجعي');
    expect(html).toContain('لا توجد مبيعات في هذه الفترة');
    expect(html).not.toContain('NaN');
    expect(render('pnl', false)).not.toContain('تعديل تكلفة الأصناف بأثر رجعي');
  });
});

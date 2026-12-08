// Permanent removal of an invoice and every figure it contributed to.
// Plain row deletes/updates, so the POS local node mirrors them in both directions.

const DEBT_PAYMENT_PREFIX = 'سداد ذمة';
const DEBT_CASH_IN_PREFIX = 'سداد ذمم نقدي';

const inWindow = (at: Date, shift: { openedAt: Date; closedAt: Date | null }) =>
  at >= shift.openedAt && (!shift.closedAt || at <= shift.closedAt);

/** Removes this sale's cash from shifts and drawer movements. */
async function reverseDrawerEffects(tx: any, sale: any) {
  const debtPayments = (sale.payments || []).filter((p: any) => String(p.terminalRef || '').startsWith(DEBT_PAYMENT_PREFIX));

  // Debt collected later was added to that day's drawer as a CASH_IN movement.
  for (const payment of debtPayments.filter((p: any) => p.method === 'CASH')) {
    const at = new Date(payment.createdAt).getTime();
    const movement = await tx.cashMovement.findFirst({
      where: {
        type: 'CASH_IN',
        reason: { startsWith: DEBT_CASH_IN_PREFIX },
        amountFils: { gte: payment.amount },
        createdAt: { gte: new Date(at - 30_000), lte: new Date(at + 30_000) },
      },
      include: { shift: true },
    });
    if (!movement) continue;
    const left = movement.amountFils - payment.amount;
    if (left > 0) await tx.cashMovement.update({ where: { id: movement.id }, data: { amountFils: left } });
    else await tx.cashMovement.delete({ where: { id: movement.id } });
    if (movement.shift?.status === 'CLOSED') {
      await adjustClosedShift(tx, movement.shift.id, { cash: -payment.amount });
    }
  }

  // The shift the sale was made in stored its expected cash when it closed.
  if (sale.shiftId && sale.invoice) {
    const shift = await tx.shift.findUnique({ where: { id: sale.shiftId } });
    if (shift?.status === 'CLOSED') {
      const collectedAfterClose = (method: string) =>
        debtPayments
          .filter((p: any) => p.method === method && shift.closedAt && new Date(p.createdAt) > shift.closedAt)
          .reduce((acc: number, p: any) => acc + p.amount, 0);
      await adjustClosedShift(tx, shift.id, {
        cash: -(sale.invoice.cashAppliedFils - collectedAfterClose('CASH')),
        card: -(sale.invoice.cardAppliedFils - collectedAfterClose('CARD')),
      });
    }
  }

  // Cash handed back for this sale's returns no longer left any drawer.
  for (const ret of sale.returns || []) {
    if ((ret.refundMethod || 'CASH') !== 'CASH') continue;
    const shifts = await tx.shift.findMany({
      where: { employeeId: ret.employeeId, status: 'CLOSED', openedAt: { lte: ret.createdAt } },
      orderBy: { openedAt: 'desc' },
      take: 1,
    });
    if (shifts[0] && inWindow(ret.createdAt, shifts[0])) {
      await adjustClosedShift(tx, shifts[0].id, { cash: ret.totalAmount, refund: -ret.totalAmount });
    }
  }
}

async function adjustClosedShift(tx: any, shiftId: string, delta: { cash?: number; card?: number; refund?: number }) {
  const shift = await tx.shift.findUnique({ where: { id: shiftId } });
  if (!shift || shift.expectedCashFils == null) return;
  const expectedCashFils = shift.expectedCashFils + (delta.cash || 0);
  await tx.shift.update({
    where: { id: shiftId },
    data: {
      expectedCashFils,
      varianceFils: shift.actualCashFils == null ? shift.varianceFils : shift.actualCashFils - expectedCashFils,
      cardRecordedFils: shift.cardRecordedFils == null ? null : shift.cardRecordedFils + (delta.card || 0),
      refundFils: shift.refundFils == null ? null : shift.refundFils + (delta.refund || 0),
    },
  });
}

/**
 * Reference, id and idempotency key of recently deleted sales, so the cashier can
 * drop its browser copies (database sync cannot reach them). Invoice numbers are
 * left out on purpose: they restart after an accounting reset.
 */
export async function getDeletedSaleKeys(db: any): Promise<string[]> {
  const logs = await db.auditLog.findMany({
    where: { action: 'SALE_DELETED' },
    orderBy: { createdAt: 'desc' },
    take: 500,
    select: { entityId: true, details: true },
  });
  return logs.flatMap((log: any) => {
    let details: any = {};
    try {
      details = JSON.parse(log.details || '{}');
    } catch {}
    return [log.entityId, details.reference, details.idempotencyKey].filter(Boolean);
  });
}

export async function deleteSaleRecords(tx: any, sale: any, employeeId: string | null) {
  await reverseDrawerEffects(tx, sale);

  const returnIds = (sale.returns || []).map((r: any) => r.id);
  if (returnIds.length) {
    await tx.returnItem.deleteMany({ where: { returnId: { in: returnIds } } });
    await tx.return.deleteMany({ where: { id: { in: returnIds } } });
  }
  await tx.payment.deleteMany({ where: { saleId: sale.id } });
  await tx.invoice.deleteMany({ where: { saleId: sale.id } });
  await tx.saleItem.deleteMany({ where: { saleId: sale.id } });
  await tx.inventoryMovement.deleteMany({ where: { reference: sale.reference } });
  await tx.sale.delete({ where: { id: sale.id } });

  await tx.auditLog.create({
    data: {
      employeeId,
      action: 'SALE_DELETED',
      entityType: 'Sale',
      entityId: sale.id,
      details: JSON.stringify({
        reference: sale.reference,
        invoiceNumber: sale.invoice?.number || null,
        // processPOSCheckout refuses to re-create a deleted sale from an offline retry.
        idempotencyKey: sale.idempotencyKey || null,
        totalFils: sale.total,
        customerName: sale.customerName,
        createdAt: sale.createdAt,
        items: (sale.items || []).map((i: any) => ({ sku: i.sku, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice, costPrice: i.costPrice })),
        payments: (sale.payments || []).map((p: any) => ({ method: p.method, amount: p.amount })),
        returns: (sale.returns || []).map((r: any) => ({ totalAmount: r.totalAmount, refundMethod: r.refundMethod })),
      }),
    },
  });
}

/** Drops cached copies that server actions merge into the sales/credit/return logs. */
export function purgeSaleFromMemory(keys: (string | null | undefined)[]): number {
  const wanted = new Set(keys.filter(Boolean) as string[]);
  const g = globalThis as Record<string, any>;
  const lists = [
    g.__ghazal_pos_sales_log,
    g.__ghazal_credit_sales,
    g.__ghazal_pos_returns_log,
    g.__ghazal_demo_orders,
  ];
  let removed = 0;
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (let i = list.length - 1; i >= 0; i--) {
      const entry = list[i];
      const ids = [entry?.id, entry?.saleId, entry?.reference, entry?.invoiceNumber, entry?.saleReference];
      if (ids.some((id) => id && wanted.has(id))) {
        list.splice(i, 1);
        removed++;
      }
    }
  }
  return removed;
}

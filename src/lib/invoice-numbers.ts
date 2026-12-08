import { Prisma } from '@prisma/client';

let invoiceSequenceEnsured = false;

/**
 * Allocates the next human-readable sequential invoice number starting at 1000 (1000, 1001, 1002, ...)
 * inside the caller's database transaction. Uses PostgreSQL sequence +
 * collision-guard lookup so two cashiers can never receive the same number
 * and numbers strictly advance +1 without conflict or repetition.
 */
export async function allocateInvoiceNumber(tx: Prisma.TransactionClient): Promise<string> {
  if (process.env.GHAZAL_LOCAL_NODE === '1') {
    return allocateLocalNodeInvoiceNumber(tx);
  }
  if (!invoiceSequenceEnsured) {
    await tx.$executeRawUnsafe(
      `CREATE SEQUENCE IF NOT EXISTS "invoice_number_seq" START WITH 1000 INCREMENT BY 1;`
    );
    invoiceSequenceEnsured = true;
  }

  for (let attempt = 0; attempt < 50; attempt++) {
    let rows: Array<{ value: bigint | number }>;
    try {
      rows = await tx.$queryRaw<Array<{ value: bigint | number }>>`
        SELECT nextval('invoice_number_seq') AS value
      `;
    } catch (seqErr: any) {
      // Recover if sequence was dropped externally; otherwise propagate to abort cleanly.
      if (String(seqErr?.message || '').includes('invoice_number_seq')) {
        await tx.$executeRawUnsafe(
          `CREATE SEQUENCE IF NOT EXISTS "invoice_number_seq" START WITH 1000 INCREMENT BY 1;`
        );
        rows = await tx.$queryRaw<Array<{ value: bigint | number }>>`
          SELECT nextval('invoice_number_seq') AS value
        `;
      } else {
        throw seqErr;
      }
    }
    let value = Number(rows[0]?.value);
    if (!Number.isFinite(value)) {
      throw new Error('تعذر حجز رقم الفاتورة التالي');
    }

    // Ensure sequence never starts or stays below 1000
    if (value < 1000) {
      const raised = await tx.$queryRaw<Array<{ value: bigint | number }>>`
        SELECT setval(
          'invoice_number_seq',
          GREATEST(999, COALESCE((SELECT MAX(number::bigint) FROM "Invoice" WHERE number ~ '^[0-9]+$'), 999)),
          true
        ) AS value
      `;
      const nextRows = await tx.$queryRaw<Array<{ value: bigint | number }>>`
        SELECT nextval('invoice_number_seq') AS value
      `;
      value = Number(nextRows[0]?.value ?? raised[0]?.value);
    }

    const candidate = String(value);
    const existing = await tx.invoice.findUnique({
      where: { number: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }

  throw new Error('تعذر توليد رقم فاتورة فريد بعد عدة محاولات');
}

/**
 * Cashier-PC (local node) allocation.
 *
 * The local database is a mirror of the cloud database, so it must never invent
 * invoice numbers on its own: online orders draw from the same cloud sequence.
 * The sync agent reserves numbers from the cloud `invoice_number_seq` into
 * `ghazal_sync.invoice_pool`; each sale consumes the smallest reserved number.
 * If the pool is ever empty (long internet outage), a terminal-prefixed number
 * is used instead, which cannot collide with the purely numeric cloud numbers.
 */
async function allocateLocalNodeInvoiceNumber(tx: Prisma.TransactionClient): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const rows = await tx.$queryRaw<Array<{ number: bigint | number }>>`
      DELETE FROM ghazal_sync.invoice_pool
      WHERE number = (
        SELECT number FROM ghazal_sync.invoice_pool
        ORDER BY number
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING number
    `;
    if (rows.length === 0) break;

    const candidate = String(rows[0].number);
    const existing = await tx.invoice.findUnique({ where: { number: candidate }, select: { id: true } });
    if (!existing) return candidate;
  }

  const fallback = await tx.$queryRaw<Array<{ value: bigint | number }>>`
    SELECT nextval('ghazal_sync.offline_invoice_seq') AS value
  `;
  const terminal = (process.env.GHAZAL_TERMINAL_CODE || 'T1').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'T1';
  return `${terminal}-${String(Number(fallback[0]?.value)).padStart(6, '0')}`;
}

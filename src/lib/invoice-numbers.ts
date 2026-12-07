import { Prisma } from '@prisma/client';

let invoiceSequenceEnsured = false;

/**
 * Allocates the next human-readable sequential invoice number starting at 1000 (1000, 1001, 1002, ...)
 * inside the caller's database transaction. Uses PostgreSQL sequence +
 * collision-guard lookup so two cashiers can never receive the same number
 * and numbers strictly advance +1 without conflict or repetition.
 */
export async function allocateInvoiceNumber(tx: Prisma.TransactionClient): Promise<string> {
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

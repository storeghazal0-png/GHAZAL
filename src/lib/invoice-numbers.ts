import { Prisma } from '@prisma/client';

/**
 * Allocates the next human-readable invoice number inside the caller's database
 * transaction. PostgreSQL sequences are concurrency-safe, so two cashiers can
 * never receive the same number.
 */
export async function allocateInvoiceNumber(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ value: bigint | number }>>`
    SELECT nextval('invoice_number_seq') AS value
  `;
  const value = rows[0]?.value;
  if (value === undefined || value === null) {
    throw new Error('تعذر حجز رقم الفاتورة التالي');
  }
  return String(value);
}

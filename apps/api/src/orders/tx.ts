import type { PrismaService } from '../prisma/prisma.service';

/**
 * The client handed to an interactive transaction.
 *
 * Derived from PrismaService rather than imported, so it stays correct when
 * the generated client changes. Services take this where they must run inside
 * a caller's transaction — holding stock and writing why it moved are one
 * atomic act, not two calls that usually happen together.
 */
export type TxClient = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/**
 * Makes everything that touches one order take turns.
 *
 * A payment arriving, the customer cancelling and a second tab opening the
 * payment form can all happen in the same instant, and each reads the order
 * before it changes it. Taking this lock first means the second one reads what
 * the first one left, not what was there before it. It is released by itself
 * when the transaction ends, however it ends.
 *
 * Always taken before any stock lock, never after, so two transactions cannot
 * each be holding what the other is waiting for.
 */
export async function lockOrder(tx: TxClient, orderId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${orderId}, 0))`;
}

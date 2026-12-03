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

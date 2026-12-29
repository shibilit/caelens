import { Injectable, Logger } from '@nestjs/common';
import { InventoryReason, ReservationStatus } from '@caelens/database';
import { PREPAID_HOLD_MINUTES as SHARED_PREPAID_HOLD_MINUTES } from '@caelens/shared';

import { PrismaService } from '../prisma/prisma.service';
import type { TxClient } from './tx';

/**
 * How long an unpaid prepaid order holds its stock.
 *
 * Long enough to finish a payment including a bank's one-time password, short
 * enough that an abandoned checkout does not keep the last piece off the shop
 * for an afternoon.
 */
export const PREPAID_HOLD_MINUTES = SHARED_PREPAID_HOLD_MINUTES;

export interface Availability {
  variantId: string;
  stockQuantity: number;
  /** Held by orders that have not shipped and have not lapsed. */
  heldQuantity: number;
  /** What a new order may take. */
  availableQuantity: number;
}

/**
 * Stock held for orders that have not shipped.
 *
 * A reservation is not a stock movement. Stock leaves when a parcel does, so
 * `stockQuantity` is untouched until dispatch and a cancelled order needs no
 * compensating correction — the hold is simply released. What a shopper may
 * buy is `stockQuantity` minus live holds, which is what this computes.
 */
@Injectable()
export class ReservationsService {
  private readonly logger = new Logger(ReservationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * What is left of these variants.
   *
   * Lapsed holds are not counted. They are also actually released before any
   * order is placed — see `releaseExpired` — because the database trigger that
   * guards against over-holding counts every HELD row, lapsed or not, and the
   * two must agree.
   */
  async availability(variantIds: readonly string[]): Promise<Map<string, Availability>> {
    if (variantIds.length === 0) return new Map();

    const ids = [...new Set(variantIds)];

    const [variants, holds] = await Promise.all([
      this.prisma.productVariant.findMany({
        where: { id: { in: ids } },
        select: { id: true, stockQuantity: true },
      }),
      this.prisma.inventoryReservation.groupBy({
        by: ['variantId'],
        where: {
          variantId: { in: ids },
          status: ReservationStatus.HELD,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        _sum: { quantity: true },
      }),
    ]);

    const heldBy = new Map(holds.map((row) => [row.variantId, row._sum.quantity ?? 0]));

    return new Map(
      variants.map((variant) => {
        const heldQuantity = heldBy.get(variant.id) ?? 0;

        return [
          variant.id,
          {
            variantId: variant.id,
            stockQuantity: variant.stockQuantity,
            heldQuantity,
            availableQuantity: Math.max(0, variant.stockQuantity - heldQuantity),
          },
        ];
      }),
    );
  }

  /**
   * Gives back holds that have lapsed, so the stock can be sold again.
   *
   * Called inside the placement transaction for the variants being bought,
   * rather than on a schedule. A sweep that has to be running is a sweep that
   * is one restart away from quietly letting stock sit unsellable.
   */
  async releaseExpired(tx: TxClient, variantIds: readonly string[]): Promise<number> {
    if (variantIds.length === 0) return 0;

    const now = new Date();

    const { count } = await tx.inventoryReservation.updateMany({
      where: {
        variantId: { in: [...new Set(variantIds)] },
        status: ReservationStatus.HELD,
        expiresAt: { not: null, lte: now },
      },
      data: {
        status: ReservationStatus.RELEASED,
        releasedAt: now,
        releaseReason: 'The hold lapsed before payment arrived.',
      },
    });

    if (count > 0) {
      this.logger.log(`Released ${count} lapsed stock hold(s)`);
    }

    return count;
  }

  /**
   * Holds stock for an order.
   *
   * Must run inside the transaction that already locked these variant rows,
   * so two orders for the last piece are serialised rather than both passing
   * their availability check.
   */
  async hold(
    tx: TxClient,
    orderId: string,
    lines: ReadonlyArray<{ variantId: string; quantity: number }>,
    expiresAt: Date | null,
  ): Promise<void> {
    for (const line of lines) {
      await tx.inventoryReservation.create({
        data: {
          orderId,
          variantId: line.variantId,
          quantity: line.quantity,
          status: ReservationStatus.HELD,
          expiresAt,
        },
      });
    }
  }

  /**
   * Makes sure an unshipped order still has its stock held, taking it back if
   * the hold was let go.
   *
   * A prepaid order's hold lapses after ten minutes, and the stock may then be
   * sold to somebody else. If the customer's payment arrives after that, the
   * order cannot simply be confirmed: it would be promising a piece the shop no
   * longer has. So this takes the hold again, but only if there is enough
   * stock left once everyone else's live holds are counted. Either every line
   * is held, or nothing is changed and `SOLD_OUT` comes back.
   *
   * Runs inside the caller's transaction and locks the variant rows first, the
   * same as placing an order does, so it queues behind any order for the same
   * pieces instead of racing it.
   *
   * @param expiresAt When the hold lapses, or null to hold until it ships.
   */
  async reacquire(
    tx: TxClient,
    orderId: string,
    expiresAt: Date | null,
  ): Promise<'HELD' | 'SOLD_OUT'> {
    const items = await tx.orderItem.findMany({
      where: { orderId },
      select: { variantId: true, quantity: true },
    });

    // A line whose variant no longer exists cannot be held for anyone.
    if (items.length === 0 || items.some((item) => item.variantId === null)) return 'SOLD_OUT';

    const wanted = new Map<string, number>();
    for (const item of items) {
      wanted.set(item.variantId!, (wanted.get(item.variantId!) ?? 0) + item.quantity);
    }

    const variantIds = [...wanted.keys()].sort();

    await tx.$queryRaw`
      SELECT id FROM product_variants
       WHERE id = ANY(${variantIds}::uuid[])
       ORDER BY id
         FOR UPDATE
    `;

    await this.releaseExpired(tx, variantIds);

    const [variants, others, own] = await Promise.all([
      tx.productVariant.findMany({
        where: { id: { in: variantIds } },
        select: { id: true, stockQuantity: true },
      }),
      tx.inventoryReservation.groupBy({
        by: ['variantId'],
        where: {
          variantId: { in: variantIds },
          status: ReservationStatus.HELD,
          orderId: { not: orderId },
        },
        _sum: { quantity: true },
      }),
      tx.inventoryReservation.findMany({ where: { orderId } }),
    ]);

    const stock = new Map(variants.map((variant) => [variant.id, variant.stockQuantity]));
    const heldByOthers = new Map(others.map((row) => [row.variantId, row._sum.quantity ?? 0]));
    const ownByVariant = new Map(own.map((row) => [row.variantId, row]));

    // Judge every line before changing any of them.
    for (const [variantId, quantity] of wanted) {
      const row = ownByVariant.get(variantId);

      // Already held, or already shipped: nothing more is needed for this line.
      if (
        row &&
        (row.status === ReservationStatus.HELD || row.status === ReservationStatus.COMMITTED)
      ) {
        continue;
      }

      const free = (stock.get(variantId) ?? 0) - (heldByOthers.get(variantId) ?? 0);
      if (free < quantity) return 'SOLD_OUT';
    }

    for (const [variantId, quantity] of wanted) {
      const row = ownByVariant.get(variantId);

      if (row?.status === ReservationStatus.COMMITTED) continue;

      // Still held: only the deadline moves — renewed while a payment is in
      // progress, or removed once it has been paid.
      if (row?.status === ReservationStatus.HELD) {
        await tx.inventoryReservation.update({ where: { id: row.id }, data: { expiresAt } });
        continue;
      }

      if (row) {
        await tx.inventoryReservation.update({
          where: { id: row.id },
          data: {
            status: ReservationStatus.HELD,
            quantity,
            expiresAt,
            releasedAt: null,
            releaseReason: null,
          },
        });
      } else {
        await tx.inventoryReservation.create({
          data: { orderId, variantId, quantity, status: ReservationStatus.HELD, expiresAt },
        });
      }
    }

    return 'HELD';
  }

  /**
   * Turns holds into real stock movements, at dispatch.
   *
   * This is the moment stock actually leaves: the running total drops and an
   * InventoryMovement explains why, in the same transaction, so the count and
   * its history can never disagree.
   */
  async commit(tx: TxClient, orderId: string, orderNumber: string): Promise<void> {
    const holds = await tx.inventoryReservation.findMany({
      where: { orderId, status: ReservationStatus.HELD },
    });

    const now = new Date();

    for (const hold of holds) {
      const variant = await tx.productVariant.update({
        where: { id: hold.variantId },
        data: { stockQuantity: { decrement: hold.quantity } },
      });

      await tx.inventoryMovement.create({
        data: {
          variantId: hold.variantId,
          delta: -hold.quantity,
          balance: variant.stockQuantity,
          reason: InventoryReason.SALE,
          note: `Dispatched on order ${orderNumber}`,
        },
      });

      await tx.inventoryReservation.update({
        where: { id: hold.id },
        data: { status: ReservationStatus.COMMITTED, committedAt: now, expiresAt: null },
      });
    }
  }

  /** Gives an order's holds back — cancelled, or payment never arrived. */
  async release(tx: TxClient, orderId: string, reason: string): Promise<void> {
    await tx.inventoryReservation.updateMany({
      where: { orderId, status: ReservationStatus.HELD },
      data: {
        status: ReservationStatus.RELEASED,
        releasedAt: new Date(),
        releaseReason: reason.slice(0, 200),
        expiresAt: null,
      },
    });
  }

  /** When a prepaid hold placed now should lapse. */
  static expiryFromNow(now = new Date()): Date {
    return new Date(now.getTime() + PREPAID_HOLD_MINUTES * 60_000);
  }
}

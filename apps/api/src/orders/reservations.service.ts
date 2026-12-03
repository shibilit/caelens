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

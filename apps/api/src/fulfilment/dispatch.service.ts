import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  DispatchStatus,
  OrderEventKind,
  OrderStatus,
  PayableStatus,
  PaymentStatus,
  Prisma,
  ShipmentStatus,
} from '@caelens/database';

import { ConfigService } from '@nestjs/config';

import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { dispatchedMail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import { ReservationsService } from '../orders/reservations.service';
import type { TxClient } from '../orders/tx';
import type {
  ConfirmDispatchDto,
  CreateDispatchDto,
  RecordShipmentEventDto,
  ShipDispatchDto,
} from './dto/fulfilment.dto';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/** Where a dispatch may go next. A supplier's answer is not a free-for-all. */
const DISPATCH_TRANSITIONS: Record<DispatchStatus, readonly DispatchStatus[]> = {
  [DispatchStatus.REQUESTED]: [
    DispatchStatus.CONFIRMED,
    DispatchStatus.REJECTED,
    DispatchStatus.CANCELLED,
  ],
  [DispatchStatus.CONFIRMED]: [DispatchStatus.PACKED, DispatchStatus.CANCELLED],
  [DispatchStatus.PACKED]: [DispatchStatus.DISPATCHED, DispatchStatus.CANCELLED],
  [DispatchStatus.DISPATCHED]: [],
  [DispatchStatus.REJECTED]: [],
  [DispatchStatus.CANCELLED]: [],
};

/**
 * Asking the supplier to send an order, and following the parcel.
 *
 * The whole chain of PRD §6.1 lives here: a dispatch request goes out, the
 * supplier confirms they hold the variant, they pack and hand it to a courier,
 * tracking is recorded, and delivery is confirmed. Each step is a state the
 * business can be in and be asked about, which is why none of them is inferred
 * from another.
 *
 * Two moments matter more than the rest. Dispatch is when stock actually
 * leaves CAELENS. Delivery is when CAELENS starts owing the supplier — and
 * nothing else makes that true, least of all the customer having paid.
 */
@Injectable()
export class DispatchService {
  private readonly logger = new Logger(DispatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly reservations: ReservationsService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  // -------------------------------------------------------------------------
  // Raising a dispatch
  // -------------------------------------------------------------------------

  /**
   * Asks a supplier to send an order.
   *
   * Only for an order that is confirmed: a prepaid order that nobody has paid
   * for is not something to put a supplier to work on, and the order's status
   * already encodes that distinction.
   *
   * The cost is read from the supplier's prices now and frozen, like an order
   * line. Renegotiating a cost price next month must not rewrite what this
   * dispatch was worth.
   */
  async create(orderId: string, dto: CreateDispatchDto, actor: ActorContext) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, dispatch: true },
    });

    if (!order) throw new NotFoundException('Order not found');

    if (order.dispatch) {
      throw new BadRequestException('This order has already been sent to a supplier.');
    }

    if (order.status !== OrderStatus.CONFIRMED && order.status !== OrderStatus.PROCESSING) {
      throw new BadRequestException(
        order.status === OrderStatus.PENDING
          ? 'This order is still waiting for payment.'
          : `An order that is ${order.status.toLowerCase()} cannot be dispatched.`,
      );
    }

    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!supplier?.isActive) throw new NotFoundException('Supplier not found');

    const costPaise = await this.costOf(dto.supplierId, order.items);

    const dispatch = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supplierDispatch.create({
        data: {
          orderId,
          supplierId: dto.supplierId,
          costPaise,
          note: dto.note?.slice(0, 2000) ?? null,
          actorId: actor.actorId,
        },
      });

      // The customer sees "being prepared" from here.
      if (order.status === OrderStatus.CONFIRMED) {
        await tx.order.update({ where: { id: orderId }, data: { status: OrderStatus.PROCESSING } });
      }

      await tx.orderEvent.create({
        data: {
          orderId,
          kind: OrderEventKind.STATUS_CHANGED,
          message: 'Being prepared for dispatch.',
          fromStatus: order.status,
          toStatus: OrderStatus.PROCESSING,
          actorId: actor.actorId,
        },
      });

      return created;
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.dispatch_requested',
      entityType: 'order',
      entityId: orderId,
      metadata: { orderNumber: order.orderNumber, supplier: supplier.code, costPaise },
      ipAddress: actor.ipAddress,
    });

    return dispatch;
  }

  /** What the goods on an order cost CAELENS, from the supplier's prices. */
  private async costOf(
    supplierId: string,
    items: Array<{ variantId: string | null; quantity: number }>,
  ): Promise<number> {
    const variantIds = items
      .map((item) => item.variantId)
      .filter((id): id is string => id !== null);

    if (variantIds.length === 0) return 0;

    const listings = await this.prisma.supplierProduct.findMany({
      where: { supplierId, variantId: { in: variantIds }, isActive: true },
    });

    const priceBy = new Map(listings.map((row) => [row.variantId, row.costPricePaise]));

    // A variant the supplier has no price for contributes nothing rather than
    // guessing. The dispatch is still raised — the goods exist, somebody just
    // has not recorded what they cost — and the gap is visible as a payable
    // that looks too small.
    const missing = variantIds.filter((id) => !priceBy.has(id));
    if (missing.length > 0) {
      this.logger.warn(
        `Supplier ${supplierId} has no cost price for ${missing.length} variant(s); ` +
          'the dispatch cost will be understated until they are set.',
      );
    }

    return items.reduce(
      (total, item) => total + (priceBy.get(item.variantId ?? '') ?? 0) * item.quantity,
      0,
    );
  }

  // -------------------------------------------------------------------------
  // The supplier answering
  // -------------------------------------------------------------------------

  async confirm(dispatchId: string, dto: ConfirmDispatchDto, actor: ActorContext) {
    return this.move(dispatchId, DispatchStatus.CONFIRMED, actor, {
      supplierNote: dto.supplierNote,
      customerMessage: 'The supplier has confirmed your order.',
    });
  }

  async markPacked(dispatchId: string, actor: ActorContext) {
    return this.move(dispatchId, DispatchStatus.PACKED, actor, {
      customerMessage: 'Your order has been packed.',
    });
  }

  /**
   * The supplier cannot fulfil it.
   *
   * Out of stock at their end, damaged, or declined. The order is not
   * cancelled automatically — somebody has to decide whether to try another
   * supplier or refund — but the stock hold is released, because holding stock
   * for a parcel nobody is going to send helps no one.
   */
  async reject(dispatchId: string, reason: string, actor: ActorContext) {
    const dispatch = await this.mustFind(dispatchId);
    this.assertTransition(dispatch.status, DispatchStatus.REJECTED);

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.supplierDispatch.update({
        where: { id: dispatchId },
        data: { status: DispatchStatus.REJECTED, rejectionReason: reason.slice(0, 300) },
      });

      await this.reservations.release(tx, dispatch.orderId, `Supplier could not fulfil: ${reason}`);

      await tx.orderEvent.create({
        data: {
          orderId: dispatch.orderId,
          kind: OrderEventKind.NOTE,
          message: `The supplier could not fulfil this order: ${reason}`,
          isCustomerVisible: false,
          actorId: actor.actorId,
        },
      });

      return row;
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.dispatch_rejected',
      entityType: 'order',
      entityId: dispatch.orderId,
      metadata: { reason },
      ipAddress: actor.ipAddress,
    });

    return updated;
  }

  /**
   * The parcel has gone.
   *
   * The heaviest moment in the chain, and all of it in one transaction:
   * stock leaves the catalogue, the order becomes dispatched, a shipment
   * starts tracking, and a payable appears — PENDING, because the supplier is
   * not owed anything until the parcel arrives.
   */
  async ship(dispatchId: string, dto: ShipDispatchDto, actor: ActorContext) {
    const dispatch = await this.mustFind(dispatchId);
    this.assertTransition(dispatch.status, DispatchStatus.DISPATCHED);

    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: dispatch.orderId },
      include: { items: true },
    });

    const result = await this.prisma.$transaction(
      async (tx) => {
        const now = new Date();

        await tx.supplierDispatch.update({
          where: { id: dispatchId },
          data: { status: DispatchStatus.DISPATCHED, dispatchedAt: now },
        });

        // Stock leaves here, as inventory movements, in this same transaction.
        await this.reservations.commit(tx, order.id, order.orderNumber);

        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.DISPATCHED },
        });

        const shipment = await tx.shipment.create({
          data: {
            orderId: order.id,
            dispatchId,
            status: ShipmentStatus.PENDING,
            courierName: dto.courierName?.slice(0, 120) ?? null,
            trackingNumber: dto.trackingNumber?.slice(0, 120) ?? null,
            trackingUrl: dto.trackingUrl?.slice(0, 600) ?? null,
            shippingCostPaise: dto.shippingCostPaise ?? 0,
            shippingPaidBy: dto.shippingPaidBy ?? 'SUPPLIER',
            // What the customer was charged for delivery is what we have
            // recovered. Recording both is the point of PRD §6.3.
            shippingRecoveredPaise: order.shippingPaise,
            shippedAt: now,
            expectedAt: dto.expectedAt ? new Date(dto.expectedAt) : null,
          },
        });

        await tx.shipmentEvent.create({
          data: {
            shipmentId: shipment.id,
            status: ShipmentStatus.PENDING,
            description: dto.courierName
              ? `Handed to ${dto.courierName}.`
              : 'Handed to the courier.',
            occurredAt: now,
            actorId: actor.actorId,
          },
        });

        // PENDING, not ELIGIBLE. The supplier is owed on delivery, not on
        // dispatch — PRD §6.2 names this as the mistake to avoid.
        await this.createPayable(tx, {
          orderId: order.id,
          supplierId: dispatch.supplierId,
          dispatchId,
          amountPaise: dispatch.costPaise,
          shippingAdjustmentPaise: dto.supplierPaysShipping ? 0 : (dto.shippingCostPaise ?? 0),
          hasItems: order.items.length > 0,
        });

        await tx.orderEvent.create({
          data: {
            orderId: order.id,
            kind: OrderEventKind.STATUS_CHANGED,
            message: dto.trackingNumber
              ? `On its way. Tracking number ${dto.trackingNumber}.`
              : 'On its way.',
            fromStatus: OrderStatus.PROCESSING,
            toStatus: OrderStatus.DISPATCHED,
            actorId: actor.actorId,
          },
        });

        return shipment;
      },
      { timeout: 15_000 },
    );

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.dispatched',
      entityType: 'order',
      entityId: order.id,
      metadata: {
        orderNumber: order.orderNumber,
        courier: dto.courierName,
        trackingNumber: dto.trackingNumber,
      },
      ipAddress: actor.ipAddress,
    });

    const siteUrl = this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');

    await this.mail.send({
      to: order.contactEmail,
      idempotencyKey: `dispatched-${order.orderNumber}`,
      ...dispatchedMail({
        orderNumber: order.orderNumber,
        orderUrl: order.userId
          ? `${siteUrl}/orders/${order.orderNumber}`
          : `${siteUrl}/track-order`,
        courierName: result.courierName,
        trackingNumber: result.trackingNumber,
        trackingUrl: result.trackingUrl,
        codDuePaise: order.paymentMethod === 'COD' ? order.totalPaise - order.paidPaise : undefined,
      }),
    });

    return result;
  }

  // -------------------------------------------------------------------------
  // Following the parcel
  // -------------------------------------------------------------------------

  /**
   * Records a tracking update.
   *
   * Delivery is the one that matters: it closes the order and makes the
   * supplier's payable eligible. Everything else is a line in a history the
   * customer can read.
   */
  async recordEvent(shipmentId: string, dto: RecordShipmentEventDto, actor: ActorContext) {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id: shipmentId },
      include: { order: true },
    });

    if (!shipment) throw new NotFoundException('Shipment not found');

    if (shipment.status === ShipmentStatus.DELIVERED) {
      throw new BadRequestException('This parcel has already been delivered.');
    }

    const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();

    return this.prisma.$transaction(async (tx) => {
      await tx.shipmentEvent.create({
        data: {
          shipmentId,
          status: dto.status,
          description: dto.description.slice(0, 400),
          location: dto.location?.slice(0, 160) ?? null,
          occurredAt,
          source: dto.source?.slice(0, 40) ?? 'MANUAL',
          actorId: actor.actorId,
        },
      });

      await tx.shipment.update({
        where: { id: shipmentId },
        data: {
          status: dto.status,
          ...(dto.status === ShipmentStatus.DELIVERED ? { deliveredAt: occurredAt } : {}),
        },
      });

      if (dto.status === ShipmentStatus.DELIVERED) {
        await this.onDelivered(tx, shipment.orderId, occurredAt, actor.actorId);
      }

      if (dto.status === ShipmentStatus.RTO) {
        await this.onReturnToOrigin(tx, shipment.orderId, dto.description, actor.actorId);
      }

      if (dto.status === ShipmentStatus.FAILED) {
        await tx.orderEvent.create({
          data: {
            orderId: shipment.orderId,
            kind: OrderEventKind.NOTE,
            message: `Delivery was attempted and did not succeed: ${dto.description}`,
            actorId: actor.actorId,
          },
        });
      }

      return tx.shipment.findUniqueOrThrow({
        where: { id: shipmentId },
        include: { events: { orderBy: { occurredAt: 'desc' } } },
      });
    });
  }

  /**
   * The parcel arrived.
   *
   * Closes the order and makes the payable eligible — the agreed condition in
   * PRD §6. `settlementDays` on the supplier lets a net-N arrangement push the
   * eligible date out without changing anything else.
   */
  private async onDelivered(
    tx: TxClient,
    orderId: string,
    deliveredAt: Date,
    actorId: string,
  ): Promise<void> {
    await tx.order.update({ where: { id: orderId }, data: { status: OrderStatus.DELIVERED } });

    const payable = await tx.supplierPayable.findUnique({
      where: { orderId },
      include: { supplier: true },
    });

    if (payable && payable.status === PayableStatus.PENDING) {
      const eligibleAt = new Date(deliveredAt);
      eligibleAt.setDate(eligibleAt.getDate() + payable.supplier.settlementDays);

      await tx.supplierPayable.update({
        where: { id: payable.id },
        data: { status: PayableStatus.ELIGIBLE, eligibleAt },
      });
    }

    await tx.orderEvent.create({
      data: {
        orderId,
        kind: OrderEventKind.STATUS_CHANGED,
        message: 'Delivered. We hope you like it.',
        toStatus: OrderStatus.DELIVERED,
        actorId,
      },
    });
  }

  /**
   * The parcel came back undelivered.
   *
   * The goods go back to the supplier, not to CAELENS, so there is nothing to
   * restock — and nothing to pay for either, so the payable is cancelled. A
   * prepaid customer is owed their money, which is left for a person to do
   * because refunding automatically on a courier status would be trusting a
   * courier feed with the till.
   */
  private async onReturnToOrigin(
    tx: TxClient,
    orderId: string,
    description: string,
    actorId: string,
  ): Promise<void> {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });

    await tx.supplierPayable.updateMany({
      where: { orderId, status: { in: [PayableStatus.PENDING, PayableStatus.ELIGIBLE] } },
      data: {
        status: PayableStatus.CANCELLED,
        holdReason: 'Returned to origin — the goods came back to the supplier.',
      },
    });

    await tx.orderEvent.create({
      data: {
        orderId,
        kind: OrderEventKind.NOTE,
        message: `The parcel was returned to the sender: ${description}`,
        isCustomerVisible: false,
        actorId,
      },
    });

    if (order.paymentStatus === PaymentStatus.PAID) {
      await tx.orderEvent.create({
        data: {
          orderId,
          kind: OrderEventKind.NOTE,
          message: 'Paid order returned to origin — a refund is owed and has not been issued.',
          isCustomerVisible: false,
          actorId,
        },
      });
    }
  }

  // -------------------------------------------------------------------------

  /**
   * Creates a payable with its total already reconciled to its parts.
   *
   * A dispatch of real goods that comes to nothing is a cost price nobody has
   * recorded, not a free parcel. That payable is put on hold rather than left
   * sitting at zero: on hold it is visible in the dashboard and refuses to be
   * settled, where a zero would quietly look like a closed account.
   */
  private async createPayable(
    tx: TxClient,
    input: {
      orderId: string;
      supplierId: string;
      dispatchId: string;
      amountPaise: number;
      shippingAdjustmentPaise: number;
      hasItems: boolean;
    },
  ): Promise<void> {
    const payablePaise = input.amountPaise + input.shippingAdjustmentPaise;
    const unpriced = input.hasItems && payablePaise === 0;

    await tx.supplierPayable.create({
      data: {
        orderId: input.orderId,
        supplierId: input.supplierId,
        dispatchId: input.dispatchId,
        status: unpriced ? PayableStatus.ON_HOLD : PayableStatus.PENDING,
        holdReason: unpriced
          ? 'No cost price is recorded for these items, so what is owed is unknown.'
          : null,
        amountPaise: input.amountPaise,
        shippingAdjustmentPaise: input.shippingAdjustmentPaise,
        deductionPaise: 0,
        // The database checks this sum too; computing it here keeps the two
        // from ever being written apart.
        payablePaise,
      },
    });
  }

  private async move(
    dispatchId: string,
    to: DispatchStatus,
    actor: ActorContext,
    options: { supplierNote?: string; customerMessage?: string },
  ) {
    const dispatch = await this.mustFind(dispatchId);
    this.assertTransition(dispatch.status, to);

    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.supplierDispatch.update({
        where: { id: dispatchId },
        data: {
          status: to,
          ...(options.supplierNote ? { supplierNote: options.supplierNote.slice(0, 2000) } : {}),
          ...(to === DispatchStatus.CONFIRMED ? { confirmedAt: now } : {}),
          ...(to === DispatchStatus.PACKED ? { packedAt: now } : {}),
        },
      });

      if (options.customerMessage) {
        await tx.orderEvent.create({
          data: {
            orderId: dispatch.orderId,
            kind: OrderEventKind.NOTE,
            message: options.customerMessage,
            actorId: actor.actorId,
          },
        });
      }

      return updated;
    });
  }

  private async mustFind(id: string) {
    const dispatch = await this.prisma.supplierDispatch.findUnique({ where: { id } });
    if (!dispatch) throw new NotFoundException('Dispatch not found');
    return dispatch;
  }

  private assertTransition(from: DispatchStatus, to: DispatchStatus): void {
    if (!DISPATCH_TRANSITIONS[from].includes(to)) {
      throw new BadRequestException(
        `A dispatch that is ${from.toLowerCase()} cannot become ${to.toLowerCase()}.`,
      );
    }
  }
}

export { DISPATCH_TRANSITIONS };
export type { Prisma };

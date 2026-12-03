import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  InventoryReason,
  OrderEventKind,
  OrderStatus,
  PayableStatus,
  PaymentMethod,
  ReturnStatus,
  ReturnedCondition,
} from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PaymentsService } from '../payments/payments.service';
import { PrismaService } from '../prisma/prisma.service';
import type { TxClient } from '../orders/tx';
import type { ApproveReturnDto, ReceiveReturnDto, RequestReturnDto } from './dto/fulfilment.dto';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/** How long after delivery a return may be asked for. */
const RETURN_WINDOW_DAYS = 7;

/** Where a return may go next. */
const TRANSITIONS: Record<ReturnStatus, readonly ReturnStatus[]> = {
  [ReturnStatus.REQUESTED]: [ReturnStatus.APPROVED, ReturnStatus.REJECTED, ReturnStatus.CANCELLED],
  [ReturnStatus.APPROVED]: [ReturnStatus.IN_TRANSIT, ReturnStatus.CANCELLED],
  [ReturnStatus.IN_TRANSIT]: [ReturnStatus.RECEIVED, ReturnStatus.CANCELLED],
  [ReturnStatus.RECEIVED]: [ReturnStatus.RESOLVED],
  [ReturnStatus.RESOLVED]: [],
  [ReturnStatus.REJECTED]: [],
  [ReturnStatus.CANCELLED]: [],
};

/**
 * Things coming back.
 *
 * The order of operations is the point. A return is agreed before anything
 * moves, the goods are looked at before they go back into stock, and money is
 * returned last — after somebody has seen what actually arrived. Refunding on
 * a request, or restocking on a promise, are both ways of giving away stock
 * that never came back.
 *
 * Only an item confirmed GOOD is restocked, and the database refuses the row
 * otherwise. A damaged item is written off and becomes a conversation with the
 * supplier, which is what the payable's deduction is for.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly audit: AuditService,
  ) {}

  // -------------------------------------------------------------------------
  // The customer asking
  // -------------------------------------------------------------------------

  async request(userId: string, orderNumber: string, dto: RequestReturnDto) {
    const order = await this.prisma.order.findFirst({
      where: { orderNumber, userId },
      include: { items: true, returns: true },
    });

    if (!order) throw new NotFoundException('Order not found');

    if (order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestException('A return can be requested once the order has been delivered.');
    }

    const delivered = await this.prisma.shipment.findFirst({
      where: { orderId: order.id, deliveredAt: { not: null } },
      orderBy: { deliveredAt: 'desc' },
    });

    if (delivered?.deliveredAt) {
      const deadline = new Date(delivered.deliveredAt);
      deadline.setDate(deadline.getDate() + RETURN_WINDOW_DAYS);

      if (Date.now() > deadline.getTime()) {
        throw new BadRequestException(
          `Returns close ${RETURN_WINDOW_DAYS} days after delivery. Contact us and we will see what we can do.`,
        );
      }
    }

    // Widened deliberately: the literal array narrows to its four members,
    // and `includes` then refuses any other ReturnStatus as an argument.
    const stillOpen: readonly ReturnStatus[] = [
      ReturnStatus.REQUESTED,
      ReturnStatus.APPROVED,
      ReturnStatus.IN_TRANSIT,
      ReturnStatus.RECEIVED,
    ];

    const open = order.returns.find((row) => stillOpen.includes(row.status));

    if (open) {
      throw new BadRequestException('There is already a return open on this order.');
    }

    // Quantities are checked against the order, and against what has already
    // gone back, so the same shirt cannot be returned twice.
    const alreadyReturned = await this.returnedQuantities(order.id);
    const itemsById = new Map(order.items.map((item) => [item.id, item]));

    for (const line of dto.items) {
      const item = itemsById.get(line.orderItemId);
      if (!item) throw new BadRequestException('That item is not on this order.');

      const remaining = item.quantity - (alreadyReturned.get(item.id) ?? 0);

      if (line.quantity > remaining) {
        throw new BadRequestException(
          `Only ${remaining} of ${item.productName} can still be returned.`,
        );
      }
    }

    const returnNumber = await this.nextReturnNumber();

    const created = await this.prisma.return.create({
      data: {
        orderId: order.id,
        returnNumber,
        kind: dto.kind ?? 'REFUND',
        reason: dto.reason.slice(0, 300),
        customerNote: dto.customerNote?.slice(0, 500) ?? null,
        actorId: userId,
        items: {
          create: dto.items.map((line) => ({
            orderItemId: line.orderItemId,
            quantity: line.quantity,
          })),
        },
      },
      include: { items: true },
    });

    await this.prisma.orderEvent.create({
      data: {
        orderId: order.id,
        kind: OrderEventKind.NOTE,
        message: `Return ${returnNumber} requested. We will be in touch.`,
        actorId: userId,
      },
    });

    return created;
  }

  async listForUser(userId: string) {
    return this.prisma.return.findMany({
      where: { order: { userId } },
      orderBy: { requestedAt: 'desc' },
      take: 50,
      include: {
        items: true,
        order: { select: { orderNumber: true } },
      },
    });
  }

  // -------------------------------------------------------------------------
  // Staff deciding
  // -------------------------------------------------------------------------

  async list(status?: ReturnStatus) {
    return this.prisma.return.findMany({
      where: status ? { status } : undefined,
      orderBy: [{ status: 'asc' }, { requestedAt: 'asc' }],
      take: 100,
      include: {
        items: { include: { orderItem: true } },
        order: {
          select: { id: true, orderNumber: true, contactEmail: true, totalPaise: true },
        },
      },
    });
  }

  async get(id: string) {
    const found = await this.prisma.return.findUnique({
      where: { id },
      include: {
        items: { include: { orderItem: true } },
        order: {
          include: { payments: { orderBy: { createdAt: 'desc' } } },
        },
      },
    });

    if (!found) throw new NotFoundException('Return not found');
    return found;
  }

  /**
   * Agrees to a return, and to what it is worth.
   *
   * The refund figure is fixed here rather than at resolution. A customer who
   * was told "₹2,990" should get ₹2,990, not whatever an arithmetic change
   * three weeks later produces.
   */
  async approve(id: string, dto: ApproveReturnDto, actor: ActorContext) {
    const found = await this.get(id);
    this.assertTransition(found.status, ReturnStatus.APPROVED);

    // Default to the value of the lines being returned, which is the fair
    // starting point; delivery is not refunded unless somebody says so.
    const lineValue = found.items.reduce(
      (total, line) => total + line.orderItem.unitPricePaise * line.quantity,
      0,
    );

    const approvedRefundPaise = dto.approvedRefundPaise ?? lineValue;

    if (approvedRefundPaise > found.order.totalPaise) {
      throw new BadRequestException('A refund cannot exceed what the order was worth.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.return.update({
        where: { id },
        data: {
          status: ReturnStatus.APPROVED,
          approvedAt: new Date(),
          approvedRefundPaise,
          internalNote: dto.internalNote?.slice(0, 2000) ?? found.internalNote,
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: found.orderId,
          kind: OrderEventKind.NOTE,
          message: `Return ${found.returnNumber} approved. Send the items back and we will refund you.`,
          actorId: actor.actorId,
        },
      });

      return row;
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.return_approved',
      entityType: 'return',
      entityId: id,
      metadata: { returnNumber: found.returnNumber, approvedRefundPaise },
      ipAddress: actor.ipAddress,
    });

    return updated;
  }

  async reject(id: string, reason: string, actor: ActorContext) {
    const found = await this.get(id);
    this.assertTransition(found.status, ReturnStatus.REJECTED);

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.return.update({
        where: { id },
        data: {
          status: ReturnStatus.REJECTED,
          rejectionReason: reason.slice(0, 300),
          resolvedAt: new Date(),
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: found.orderId,
          kind: OrderEventKind.NOTE,
          message: `Return ${found.returnNumber} could not be accepted: ${reason}`,
          actorId: actor.actorId,
        },
      });

      return row;
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.return_rejected',
      entityType: 'return',
      entityId: id,
      metadata: { returnNumber: found.returnNumber, reason },
      ipAddress: actor.ipAddress,
    });

    return updated;
  }

  async markInTransit(id: string, actor: ActorContext) {
    const found = await this.get(id);
    this.assertTransition(found.status, ReturnStatus.IN_TRANSIT);

    return this.prisma.return.update({
      where: { id },
      data: { status: ReturnStatus.IN_TRANSIT, actorId: actor.actorId },
    });
  }

  /**
   * The goods arrived, and somebody has looked at them.
   *
   * This is where each line gets a condition, and it has to happen before
   * anything is restocked or refunded — which is the whole reason the status
   * exists rather than going straight from approved to resolved.
   */
  async receive(id: string, dto: ReceiveReturnDto, actor: ActorContext) {
    const found = await this.get(id);
    this.assertTransition(found.status, ReturnStatus.RECEIVED);

    const byId = new Map(found.items.map((line) => [line.id, line]));

    for (const line of dto.items) {
      if (!byId.has(line.returnItemId)) {
        throw new BadRequestException('That line is not part of this return.');
      }
    }

    if (dto.items.length !== found.items.length) {
      throw new BadRequestException('Give a condition for every item on the return.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const line of dto.items) {
        await tx.returnItem.update({
          where: { id: line.returnItemId },
          data: { condition: line.condition, note: line.note?.slice(0, 400) ?? null },
        });
      }

      const row = await tx.return.update({
        where: { id },
        data: { status: ReturnStatus.RECEIVED, receivedAt: new Date() },
      });

      await tx.orderEvent.create({
        data: {
          orderId: found.orderId,
          kind: OrderEventKind.NOTE,
          message: `Return ${found.returnNumber} received. Checking the items over.`,
          actorId: actor.actorId,
        },
      });

      return row;
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.return_received',
      entityType: 'return',
      entityId: id,
      metadata: {
        returnNumber: found.returnNumber,
        conditions: dto.items.map((line) => line.condition),
      },
      ipAddress: actor.ipAddress,
    });

    return updated;
  }

  /**
   * Closes a return: stock back, money back.
   *
   * Restocking and refunding happen in that order and in one transaction for
   * the stock part. The refund is issued afterwards through the gateway, which
   * is a network call and so cannot be inside a database transaction — if it
   * fails, the stock is already correct and the refund is visible as pending
   * rather than lost.
   *
   * A cash-on-delivery order has no gateway payment to reverse, so it is
   * marked for a manual transfer rather than quietly doing nothing.
   */
  async resolve(id: string, actor: ActorContext) {
    const found = await this.get(id);
    this.assertTransition(found.status, ReturnStatus.RESOLVED);

    const unchecked = found.items.filter((line) => line.condition === null);
    if (unchecked.length > 0) {
      throw new BadRequestException('Record the condition of every item before closing this.');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.restock(tx, found.items, found.returnNumber, actor.actorId);

      // A damaged item is a claim against the supplier, not a loss to absorb
      // silently. Flagging the payable is as far as this goes automatically —
      // deciding the deduction is a person's job.
      const damaged = found.items.filter((line) => line.condition === ReturnedCondition.DAMAGED);

      if (damaged.length > 0) {
        await tx.supplierPayable.updateMany({
          where: {
            orderId: found.orderId,
            status: { in: [PayableStatus.PENDING, PayableStatus.ELIGIBLE] },
          },
          data: {
            status: PayableStatus.ON_HOLD,
            holdReason: `Return ${found.returnNumber}: ${damaged.length} item(s) came back damaged.`,
          },
        });
      }

      await tx.return.update({
        where: { id },
        data: { status: ReturnStatus.RESOLVED, resolvedAt: new Date() },
      });
    });

    const refundPaise = found.approvedRefundPaise ?? 0;

    if (refundPaise > 0 && found.order.paymentMethod === PaymentMethod.PREPAID) {
      await this.payments.refund(
        found.orderId,
        { amountPaise: refundPaise, reason: `Return ${found.returnNumber}`, returnId: id },
        actor,
      );
    } else if (refundPaise > 0) {
      await this.prisma.orderEvent.create({
        data: {
          orderId: found.orderId,
          kind: OrderEventKind.NOTE,
          message:
            `Return ${found.returnNumber}: ${(refundPaise / 100).toFixed(2)} is owed on a cash ` +
            'order and must be transferred by hand.',
          isCustomerVisible: false,
          actorId: actor.actorId,
        },
      });
    }

    await this.prisma.orderEvent.create({
      data: {
        orderId: found.orderId,
        kind: OrderEventKind.NOTE,
        message:
          refundPaise > 0
            ? `Return ${found.returnNumber} complete. Your refund is on its way.`
            : `Return ${found.returnNumber} complete.`,
        actorId: actor.actorId,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.return_resolved',
      entityType: 'return',
      entityId: id,
      metadata: { returnNumber: found.returnNumber, refundPaise },
      ipAddress: actor.ipAddress,
    });

    return this.get(id);
  }

  // -------------------------------------------------------------------------

  /** Puts resellable items back, with a movement explaining why. */
  private async restock(
    tx: TxClient,
    items: Array<{
      id: string;
      quantity: number;
      condition: ReturnedCondition | null;
      restocked: boolean;
      orderItem: { variantId: string | null; sku: string };
    }>,
    returnNumber: string,
    actorId: string,
  ): Promise<void> {
    for (const line of items) {
      // Only good stock goes back, and only once. The database enforces the
      // first of those; `restocked` enforces the second.
      if (line.condition !== ReturnedCondition.GOOD || line.restocked) continue;
      if (!line.orderItem.variantId) continue;

      const variant = await tx.productVariant.update({
        where: { id: line.orderItem.variantId },
        data: { stockQuantity: { increment: line.quantity } },
      });

      await tx.inventoryMovement.create({
        data: {
          variantId: line.orderItem.variantId,
          delta: line.quantity,
          balance: variant.stockQuantity,
          reason: InventoryReason.RETURN,
          note: `Returned on ${returnNumber}`,
          actorId,
        },
      });

      await tx.returnItem.update({
        where: { id: line.id },
        data: { restocked: true, restockedAt: new Date() },
      });
    }
  }

  /** How much of each order line has already gone back on earlier returns. */
  private async returnedQuantities(orderId: string): Promise<Map<string, number>> {
    const rows = await this.prisma.returnItem.groupBy({
      by: ['orderItemId'],
      where: {
        returnRequest: {
          orderId,
          status: { notIn: [ReturnStatus.REJECTED, ReturnStatus.CANCELLED] },
        },
      },
      _sum: { quantity: true },
    });

    return new Map(rows.map((row) => [row.orderItemId, row._sum.quantity ?? 0]));
  }

  private async nextReturnNumber(): Promise<string> {
    const [row] = await this.prisma.$queryRaw<Array<{ nextval: bigint }>>`
      SELECT nextval('returns_number_seq') AS nextval
    `;

    const now = new Date();
    const year = String(now.getUTCFullYear()).slice(-2);
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');

    return `RT-${year}${month}-${String(row?.nextval ?? 1).padStart(5, '0')}`;
  }

  private assertTransition(from: ReturnStatus, to: ReturnStatus): void {
    if (!TRANSITIONS[from].includes(to)) {
      throw new BadRequestException(
        `A return that is ${from.toLowerCase()} cannot become ${to.toLowerCase()}.`,
      );
    }
  }
}

export { TRANSITIONS as RETURN_TRANSITIONS, RETURN_WINDOW_DAYS };

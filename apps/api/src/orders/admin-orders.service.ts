import { Injectable, NotFoundException } from '@nestjs/common';
import { OrderEventKind, OrderStatus, PaymentStatus, Prisma } from '@caelens/database';

import { PrismaService } from '../prisma/prisma.service';
import type { AddOrderNoteDto } from './dto/order.dto';
import { ALLOWED_TRANSITIONS } from './orders.service';

export interface AdminOrderQuery {
  /** Order number, customer email or phone. */
  q?: string;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  page?: number;
  pageSize?: number;
}

/**
 * Orders, as the dashboard sees them.
 *
 * Separate from `OrdersService` because the questions are different: a
 * customer asks about one order of their own, staff ask which orders need
 * attention. The two also differ in what may be read — staff see internal
 * notes and the customer's contact details, a customer sees neither of
 * someone else's.
 */
@Injectable()
export class AdminOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AdminOrderQuery) {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

    const where: Prisma.OrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      ...(query.q
        ? {
            OR: [
              { orderNumber: { contains: query.q.trim(), mode: 'insensitive' } },
              { contactEmail: { contains: query.q.trim(), mode: 'insensitive' } },
              { contactPhone: { contains: query.q.replace(/[^0-9]/g, '') || query.q.trim() } },
              { shipFullName: { contains: query.q.trim(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, totalItems] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { placedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          items: { select: { quantity: true, productName: true, imageUrl: true } },
          user: { select: { id: true, email: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

    return {
      items: rows.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        deliverySpeed: order.deliverySpeed,
        totalPaise: order.totalPaise,
        paidPaise: order.paidPaise,
        itemCount: order.items.reduce((total, item) => total + item.quantity, 0),
        firstItemName: order.items[0]?.productName ?? 'Order',
        firstItemImageUrl: order.items[0]?.imageUrl ?? null,
        customerEmail: order.contactEmail,
        customerName: order.shipFullName,
        /** True when nobody was signed in: there is no account behind it. */
        isGuest: order.userId === null,
        city: order.shipCity,
        placedAt: order.placedAt.toISOString(),
        /** What staff may move it to next, so the dashboard offers only those. */
        nextStatuses: ALLOWED_TRANSITIONS[order.status],
      })),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
      },
    };
  }

  /** One order in full, including staff-only notes and stock holds. */
  async get(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        events: { orderBy: { createdAt: 'desc' } },
        reservations: { include: { variant: { select: { sku: true, stockQuantity: true } } } },
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
        shippingZone: { select: { id: true, name: true } },
        // The supplier side of the order, so one page answers "where is it?"
        dispatch: true,
        shipments: {
          orderBy: { createdAt: 'desc' },
          include: { events: { orderBy: { occurredAt: 'desc' } } },
        },
        payable: { include: { supplier: { select: { name: true, code: true } } } },
        returns: { orderBy: { requestedAt: 'desc' }, include: { items: true } },
      },
    });

    if (!order) throw new NotFoundException('Order not found');

    return {
      ...order,
      placedAt: order.placedAt.toISOString(),
      nextStatuses: ALLOWED_TRANSITIONS[order.status],
    };
  }

  /** Counts for the dashboard's overview, in one pass over the table. */
  async counts() {
    const [byStatus, unpaid, revenue] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.order.count({
        where: { paymentStatus: PaymentStatus.PENDING, status: { not: OrderStatus.CANCELLED } },
      }),
      // Cancelled orders are not revenue, and nor is an order nobody has paid
      // for yet — this is money received, not money promised.
      this.prisma.order.aggregate({
        where: { status: { not: OrderStatus.CANCELLED } },
        _sum: { paidPaise: true },
      }),
    ]);

    const counts = Object.fromEntries(
      Object.values(OrderStatus).map((status) => [status, 0]),
    ) as Record<OrderStatus, number>;

    for (const row of byStatus) counts[row.status] = row._count._all;

    return {
      byStatus: counts,
      needingAttention: counts.PENDING + counts.CONFIRMED,
      awaitingPayment: unpaid,
      collectedPaise: revenue._sum.paidPaise ?? 0,
    };
  }

  async addNote(id: string, dto: AddOrderNoteDto, actorId: string) {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Order not found');

    return this.prisma.orderEvent.create({
      data: {
        orderId: id,
        kind: OrderEventKind.NOTE,
        message: dto.message.trim().slice(0, 400),
        // Staff-only by default: a note written for colleagues should not
        // appear on the customer's order page because someone forgot a flag.
        isCustomerVisible: dto.isCustomerVisible ?? false,
        actorId,
      },
    });
  }
}

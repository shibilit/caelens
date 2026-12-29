import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  DeliverySpeed,
  OrderEventKind,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  ShipmentStatus,
} from '@caelens/database';
import { createHash, randomBytes } from 'node:crypto';

import { AddressesService } from '../addresses/addresses.service';
import { ConfigService } from '@nestjs/config';

import { AuditService } from '../audit/audit.service';
import { CouponsService } from '../coupons/coupons.service';
import { MailService } from '../mail/mail.service';
import { orderPlacedMail, type MailOrder } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import { ShippingService } from '../shipping/shipping.service';
import { CheckoutService } from './checkout.service';
import type { OrderDto, OrderSummaryDto, OrderTrackingDto, PlaceOrderDto } from './dto/order.dto';
import { calculateTotals, formatOrderNumber, subtotalOf, withinCashLimit } from './pricing';
import { ReservationsService } from './reservations.service';
import { lockOrder, type TxClient } from './tx';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/**
 * Where an order may go next.
 *
 * M6 stops at DELIVERED. RETURNED is reachable only through the returns
 * workflow in M7, which also has to restock and refund — allowing the status
 * on its own would let an order claim to be returned with the money still
 * collected and the stock still gone.
 */
const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
  [OrderStatus.PROCESSING]: [OrderStatus.DISPATCHED, OrderStatus.CANCELLED],
  [OrderStatus.DISPATCHED]: [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.RETURNED]: [],
};

/** Statuses a customer may still stop themselves. */
const CUSTOMER_CANCELLABLE: readonly OrderStatus[] = [OrderStatus.PENDING, OrderStatus.CONFIRMED];

const ORDER_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
  dispatch: { select: { packedAt: true, dispatchedAt: true } },
  // The latest parcel, with everything that has been recorded about it.
  shipments: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    include: { events: { orderBy: { occurredAt: 'asc' } } },
  },
} satisfies Prisma.OrderInclude;

type OrderWithDetail = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

/** Cash orders one phone number may have on the way at once. */
const DEFAULT_OPEN_CASH_ORDERS = 3;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly checkout: CheckoutService,
    private readonly reservations: ReservationsService,
    private readonly addresses: AddressesService,
    private readonly shipping: ShippingService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly coupons: CouponsService,
  ) {}

  // -------------------------------------------------------------------------
  // Placing an order
  // -------------------------------------------------------------------------

  /**
   * Places an order.
   *
   * Everything that decides what the customer owes happens inside one
   * transaction, after the variant rows have been locked: the catalogue is
   * re-read, stock is re-checked, holds are written, and the order is built
   * from those figures. Nothing the browser sent about price or availability
   * is trusted, and the quote the shopper saw a moment ago is not trusted
   * either — it may be minutes old.
   *
   * A prepaid order is created PENDING with a hold that lapses, ready for the
   * payment step in M7. A cash-on-delivery order is CONFIRMED immediately and
   * holds its stock until it ships, because nothing further has to happen
   * before the supplier can pack it.
   */
  async place(
    dto: PlaceOrderDto,
    userId: string | null,
    context: { ipAddress?: string | null } = {},
  ): Promise<OrderDto> {
    // A retry of a submit that already succeeded returns the first order
    // rather than placing a second (PRD §7.3). Checked here to save the work,
    // again under the stock lock because two retries can arrive in the same
    // instant, and finally as a unique constraint in the database.
    const replay = await this.findByIdempotencyKey(dto.idempotencyKey, userId);
    if (replay) return replay;

    const destination = await this.resolveAddress(dto, userId);
    const delivery = await this.shipping.quote(destination.postalCode);

    if (!delivery.serviceable) {
      throw new BadRequestException(
        `We cannot deliver to ${destination.postalCode} yet. Try another address.`,
      );
    }

    if (dto.paymentMethod === PaymentMethod.COD && !delivery.codAvailable) {
      throw new BadRequestException(
        'Cash on delivery is not available for this address. Please pay online instead.',
      );
    }

    if (dto.paymentMethod === PaymentMethod.COD) {
      await this.assertCashAllowed(
        dto.contactEmail.trim().toLowerCase(),
        normalisePhone(dto.contactPhone),
      );
    }

    const isExpress = dto.deliverySpeed === DeliverySpeed.EXPRESS;

    if (isExpress && !delivery.express) {
      throw new BadRequestException(
        'Express delivery is not available for this address. Please choose standard delivery.',
      );
    }

    const estimate = isExpress && delivery.express ? delivery.express : delivery;
    const isCashOnDelivery = dto.paymentMethod === PaymentMethod.COD;
    const variantIds = [...new Set(dto.items.map((item) => item.variantId))];

    let placed: { order: OrderWithDetail; trackingToken: string | null } | { replay: OrderDto };

    try {
      placed = await this.prisma.$transaction(
        async (tx) => {
          // Lock the variants for the life of the transaction. Two orders for
          // the last piece now queue instead of both reading "1 available".
          // `FOR UPDATE` on the rows, ordered by id so two orders sharing
          // variants cannot deadlock by taking them in opposite orders.
          await tx.$queryRaw`
          SELECT id FROM product_variants
           WHERE id = ANY(${variantIds}::uuid[])
           ORDER BY id
             FOR UPDATE
        `;

          // Under the lock, so a second submit of the same checkout that was
          // waiting behind the first now sees the order the first one made —
          // and returns it, rather than finding the stock gone and failing.
          const already = await tx.order.findUnique({
            where: { idempotencyKey: dto.idempotencyKey },
            include: ORDER_INCLUDE,
          });

          if (already) {
            if (userId && already.userId && already.userId !== userId) {
              throw new ForbiddenException('That submission belongs to another account.');
            }

            return { replay: toOrderDto(already) };
          }

          // Lapsed holds go back before availability is judged, so an abandoned
          // checkout does not keep this sale from happening.
          await this.reservations.releaseExpired(tx, variantIds);

          const priced = await this.checkout.price(dto.items, destination.postalCode);

          if (priced.lines.length === 0) {
            throw new BadRequestException(
              'Nothing in your bag is still available. Please start again.',
            );
          }

          // Anything the catalogue changed under the shopper stops the order
          // here. They go back to a checkout that explains what moved and
          // confirm again — far better than being charged for something other
          // than what they agreed to.
          if (priced.adjustments.length > 0) {
            throw new ConflictException({
              message: 'Your bag changed while you were checking out. Please review it.',
              adjustments: priced.adjustments,
            });
          }

          // The coupon is judged here, against the goods as just priced and
          // with its row locked, and the customer is now known — so this is
          // where the per-customer limit is enforced, and where two checkouts
          // for the last use of a limited coupon are put in a queue.
          const customer = { userId, email: dto.contactEmail.trim().toLowerCase() };
          const couponCode = dto.couponCode?.trim();
          const coupon = couponCode
            ? await this.coupons.reserve(tx, couponCode, subtotalOf(priced.lines), customer)
            : null;

          const totals = calculateTotals({
            lines: priced.lines,
            delivery: {
              feePaise: delivery.feePaise,
              freeAbovePaise: delivery.freeAbovePaise,
              codFeePaise: delivery.codFeePaise,
              expressExtraPaise: delivery.express?.extraPaise ?? null,
            },
            isCashOnDelivery,
            isExpress,
            discountPaise: coupon?.discountPaise ?? 0,
          });

          if (isCashOnDelivery && !withinCashLimit(totals, delivery.codMaxPaise)) {
            throw new BadRequestException(
              'This order is above the limit for cash on delivery. Please pay online instead.',
            );
          }

          const orderNumber = await nextOrderNumber(tx);
          const token = userId ? null : randomBytes(24).toString('base64url');

          const created = await tx.order.create({
            data: {
              orderNumber,
              userId,
              status: isCashOnDelivery ? OrderStatus.CONFIRMED : OrderStatus.PENDING,
              paymentStatus: PaymentStatus.PENDING,
              paymentMethod: dto.paymentMethod,
              confirmedAt: isCashOnDelivery ? new Date() : null,

              contactEmail: dto.contactEmail.trim().toLowerCase(),
              contactPhone: normalisePhone(dto.contactPhone),

              subtotalPaise: totals.subtotalPaise,
              discountPaise: totals.discountPaise,
              couponCode: totals.discountPaise > 0 ? (coupon?.code ?? null) : null,
              shippingPaise: totals.shippingPaise,
              codFeePaise: totals.codFeePaise,
              taxPaise: totals.taxPaise,
              totalPaise: totals.totalPaise,

              shippingAddressId: destination.addressId,
              shippingZoneId: delivery.zoneId,
              shipFullName: destination.fullName,
              shipPhone: destination.phone,
              shipLine1: destination.line1,
              shipLine2: destination.line2,
              shipLandmark: destination.landmark,
              shipCity: destination.city,
              shipState: destination.state,
              shipPostalCode: destination.postalCode,

              deliverySpeed: isExpress ? DeliverySpeed.EXPRESS : DeliverySpeed.STANDARD,
              estimatedMinDays: estimate.minDays,
              estimatedMaxDays: estimate.maxDays,

              customerNote: dto.customerNote?.trim() || null,
              idempotencyKey: dto.idempotencyKey,
              // Only the hash is stored, so the database cannot be read to look
              // up other people's orders.
              trackingTokenHash: token ? hashToken(token) : null,

              items: {
                create: priced.lines.map((line) => ({
                  variantId: line.variantId,
                  productId: line.productId,
                  productName: line.productName,
                  productSlug: line.productSlug,
                  sku: line.sku,
                  size: line.size,
                  colorName: line.colorName,
                  colorHex: line.colorHex,
                  imageUrl: line.imageUrl,
                  unitPricePaise: line.unitPricePaise,
                  quantity: line.quantity,
                  lineTotalPaise: line.lineTotalPaise,
                })),
              },
            },
          });

          if (coupon && totals.discountPaise > 0) {
            await this.coupons.recordRedemption(
              tx,
              { ...coupon, discountPaise: totals.discountPaise },
              created.id,
              customer,
            );
          }

          await this.reservations.hold(
            tx,
            created.id,
            priced.lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
            // A confirmed cash-on-delivery order holds its stock until it ships.
            // An unpaid prepaid order holds it only as long as a payment takes.
            isCashOnDelivery ? null : ReservationsService.expiryFromNow(),
          );

          await tx.orderEvent.create({
            data: {
              orderId: created.id,
              kind: OrderEventKind.PLACED,
              message: isCashOnDelivery
                ? 'Order placed, to be paid on delivery.'
                : 'Order placed, awaiting payment.',
              toStatus: created.status,
              actorId: userId,
            },
          });

          const full = await tx.order.findUniqueOrThrow({
            where: { id: created.id },
            include: ORDER_INCLUDE,
          });

          return { order: full, trackingToken: token };
        },
        // Placement reads, locks and writes across several tables; the default
        // 5s is tight for a cold connection on a slow night.
        { timeout: 15_000 },
      );
    } catch (error) {
      // Two submits of one checkout that got past every check above at once:
      // the database let exactly one of them in. The other gets that order.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.findByIdempotencyKey(dto.idempotencyKey, userId);
        if (winner) return winner;
      }

      throw error;
    }

    if ('replay' in placed) return placed.replay;

    const { order, trackingToken } = placed;

    await this.audit.record({
      actorId: userId,
      action: 'order.placed',
      entityType: 'order',
      entityId: order.id,
      metadata: {
        orderNumber: order.orderNumber,
        totalPaise: order.totalPaise,
        paymentMethod: order.paymentMethod,
        isGuest: userId === null,
        couponCode: order.couponCode,
      },
      ipAddress: context.ipAddress,
    });

    if (dto.saveAddress && userId && !destination.addressId) {
      // Best effort: the order is already placed, and failing to tidy the
      // address book must not turn a successful order into an error.
      await this.addresses
        .create(userId, {
          fullName: destination.fullName,
          phone: destination.phone,
          line1: destination.line1,
          line2: destination.line2 ?? undefined,
          landmark: destination.landmark ?? undefined,
          city: destination.city,
          state: destination.state,
          postalCode: destination.postalCode,
        })
        .catch((error: unknown) => {
          this.logger.warn(
            `Could not save the address from order ${order.orderNumber}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        });
    }

    // After the transaction, never inside it: an email provider being slow
    // must not hold row locks on the stock everyone else is trying to buy,
    // and a failed email must not un-place an order.
    await this.mail.send({
      to: order.contactEmail,
      idempotencyKey: `order-placed-${order.orderNumber}`,
      ...orderPlacedMail(this.mailOrder(order, trackingToken)),
    });

    return { ...toOrderDto(order), ...(trackingToken ? { trackingToken } : {}) };
  }

  /** The order an earlier submit with this key made, if there was one. */
  private async findByIdempotencyKey(key: string, userId: string | null): Promise<OrderDto | null> {
    const existing = await this.prisma.order.findUnique({
      where: { idempotencyKey: key },
      include: ORDER_INCLUDE,
    });

    if (!existing) return null;

    // A key is random and unguessable, but it still must not hand one
    // account's order to another.
    if (userId && existing.userId && existing.userId !== userId) {
      throw new ForbiddenException('That submission belongs to another account.');
    }

    return toOrderDto(existing);
  }

  // -------------------------------------------------------------------------
  // Reading orders
  // -------------------------------------------------------------------------

  async listForUser(userId: string, limit = 25): Promise<OrderSummaryDto[]> {
    const orders = await this.prisma.order.findMany({
      where: { userId },
      orderBy: { placedAt: 'desc' },
      take: limit,
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });

    return orders.map(toSummaryDto);
  }

  async getForUser(userId: string, orderNumber: string): Promise<OrderDto> {
    const order = await this.prisma.order.findFirst({
      where: { orderNumber, userId },
      include: ORDER_INCLUDE,
    });

    if (!order) throw new NotFoundException('Order not found');
    return toOrderDto(order);
  }

  /**
   * A guest's order, found by number and the email it was sent to.
   *
   * Both are required and neither is guessable from the other, which is the
   * "secure order verification" of PRD §4.7. The route is rate-limited, so
   * the pair cannot be searched for.
   */
  async trackByEmail(orderNumber: string, contactEmail: string): Promise<OrderDto> {
    const order = await this.prisma.order.findFirst({
      where: {
        orderNumber: orderNumber.trim().toUpperCase(),
        contactEmail: contactEmail.trim().toLowerCase(),
      },
      include: ORDER_INCLUDE,
    });

    // One message for a wrong number and a wrong email alike: telling them
    // apart would say which order numbers exist.
    if (!order) {
      throw new NotFoundException('No order matches that number and email address.');
    }

    return toOrderDto(order);
  }

  /** A guest's order, from the link on their confirmation page. */
  async trackByToken(token: string): Promise<OrderDto> {
    return toOrderDto(await this.mustFindByToken(token));
  }

  /**
   * Cancellation by a guest, from their tracking link.
   *
   * A guest has no account to sign in to, so holding the token is what
   * proves the order is theirs. Without this, the only way for a guest to
   * stop an order they placed by mistake would be to email and wait — and a
   * cash-on-delivery order nobody wants still ties up stock meanwhile.
   */
  async cancelByToken(token: string, reason: string | undefined): Promise<OrderDto> {
    const order = await this.mustFindByToken(token);

    if (!CUSTOMER_CANCELLABLE.includes(order.status)) {
      throw new BadRequestException(
        'This order is already on its way. Contact us and we will help.',
      );
    }

    return this.cancel(order.id, reason ?? 'Cancelled by the customer.', null, true);
  }

  private async mustFindByToken(token: string): Promise<OrderWithDetail> {
    if (!token) throw new NotFoundException('This tracking link is not valid.');

    const order = await this.prisma.order.findFirst({
      where: { trackingTokenHash: hashToken(token) },
      include: ORDER_INCLUDE,
    });

    if (!order) throw new NotFoundException('This tracking link is not valid.');
    return order;
  }

  // -------------------------------------------------------------------------
  // Changing an order
  // -------------------------------------------------------------------------

  /** Cancellation by the customer, while it is still theirs to stop. */
  async cancelAsCustomer(
    userId: string,
    orderNumber: string,
    reason: string | undefined,
  ): Promise<OrderDto> {
    const order = await this.prisma.order.findFirst({ where: { orderNumber, userId } });
    if (!order) throw new NotFoundException('Order not found');

    if (!CUSTOMER_CANCELLABLE.includes(order.status)) {
      throw new BadRequestException(
        'This order is already on its way. Contact us and we will help.',
      );
    }

    return this.cancel(order.id, reason ?? 'Cancelled by the customer.', userId, true);
  }

  /** Cancellation by staff, allowed until the parcel has gone. */
  async cancelAsStaff(id: string, reason: string | undefined, actor: ActorContext) {
    return this.cancel(
      id,
      reason ?? 'Cancelled by CAELENS.',
      actor.actorId,
      false,
      actor.ipAddress,
    );
  }

  private async cancel(
    id: string,
    reason: string,
    actorId: string | null,
    byCustomer: boolean,
    ipAddress?: string | null,
  ): Promise<OrderDto> {
    const order = await this.prisma.$transaction(async (tx) => {
      // Takes turns with a payment arriving for this same order, so it is
      // either cancelled before the money lands or the money lands first and
      // is seen — never both at once on a stale picture.
      await lockOrder(tx, id);

      const current = await tx.order.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Order not found');

      if (!ALLOWED_TRANSITIONS[current.status].includes(OrderStatus.CANCELLED)) {
        throw new BadRequestException(
          `An order that is ${current.status.toLowerCase()} can no longer be cancelled.`,
        );
      }

      // Stock goes back first. If anything below fails the whole transaction
      // unwinds, so stock is never released without the cancellation landing.
      await this.reservations.release(tx, id, reason);

      const updated = await tx.order.update({
        where: { id },
        data: {
          status: OrderStatus.CANCELLED,
          cancelledAt: new Date(),
          cancellationReason: reason.slice(0, 300),
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: id,
          kind: OrderEventKind.CANCELLED,
          message: reason.slice(0, 400),
          fromStatus: current.status,
          toStatus: OrderStatus.CANCELLED,
          actorId,
        },
      });

      return tx.order.findUniqueOrThrow({ where: { id: updated.id }, include: ORDER_INCLUDE });
    });

    await this.audit.record({
      actorId,
      action: byCustomer ? 'order.cancelled_by_customer' : 'order.cancelled_by_staff',
      entityType: 'order',
      entityId: id,
      metadata: { orderNumber: order.orderNumber, reason },
      ipAddress,
    });

    return toOrderDto(order);
  }

  /**
   * Moves an order along, by staff.
   *
   * Dispatch is where stock actually leaves: the holds become inventory
   * movements in the same transaction as the status change, so the count and
   * the order can never disagree about whether the parcel went.
   */
  async updateStatus(
    id: string,
    to: OrderStatus,
    note: string | undefined,
    actor: ActorContext,
  ): Promise<OrderDto> {
    if (to === OrderStatus.CANCELLED) {
      return this.cancelAsStaff(id, note, actor);
    }

    const order = await this.prisma.$transaction(async (tx) => {
      const current = await tx.order.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Order not found');

      if (current.status === to) {
        throw new BadRequestException(`This order is already ${to.toLowerCase()}.`);
      }

      if (!ALLOWED_TRANSITIONS[current.status].includes(to)) {
        throw new BadRequestException(
          to === OrderStatus.RETURNED
            ? 'Returns are handled by the returns workflow, not by changing the status here.'
            : `An order that is ${current.status.toLowerCase()} cannot become ${to.toLowerCase()}.`,
        );
      }

      if (to === OrderStatus.DISPATCHED) {
        await this.reservations.commit(tx, id, current.orderNumber);
      }

      const updated = await tx.order.update({
        where: { id },
        data: {
          status: to,
          confirmedAt:
            to === OrderStatus.CONFIRMED
              ? (current.confirmedAt ?? new Date())
              : current.confirmedAt,
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: id,
          kind:
            to === OrderStatus.CONFIRMED ? OrderEventKind.CONFIRMED : OrderEventKind.STATUS_CHANGED,
          message: note?.slice(0, 400) ?? STATUS_MESSAGES[to],
          fromStatus: current.status,
          toStatus: to,
          actorId: actor.actorId,
        },
      });

      return tx.order.findUniqueOrThrow({ where: { id: updated.id }, include: ORDER_INCLUDE });
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'order.status_changed',
      entityType: 'order',
      entityId: id,
      metadata: { orderNumber: order.orderNumber, status: to },
      ipAddress: actor.ipAddress,
    });

    return toOrderDto(order);
  }

  /**
   * Records cash collected on delivery.
   *
   * Only for cash-on-delivery orders. A prepaid order is never marked paid by
   * hand: PRD §7.1 is explicit that only a verified gateway event may do that,
   * and a button that overrides it is a button that can be used to mark an
   * unpaid order paid.
   */
  async recordCodCollection(
    id: string,
    amountPaise: number,
    note: string | undefined,
    actor: ActorContext,
  ): Promise<OrderDto> {
    const order = await this.prisma.$transaction(async (tx) => {
      const current = await tx.order.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Order not found');

      if (current.paymentMethod !== PaymentMethod.COD) {
        throw new BadRequestException(
          'This is a prepaid order. Its payment status comes from the payment gateway.',
        );
      }

      if (current.paymentStatus === PaymentStatus.PAID) {
        throw new BadRequestException('This order is already recorded as paid.');
      }

      if (amountPaise > current.totalPaise) {
        throw new BadRequestException(
          'The amount collected is more than the order total. Check the figure.',
        );
      }

      const updated = await tx.order.update({
        where: { id },
        data: {
          paidPaise: amountPaise,
          paymentStatus:
            amountPaise === current.totalPaise ? PaymentStatus.PAID : PaymentStatus.PENDING,
        },
      });

      await tx.orderEvent.create({
        data: {
          orderId: id,
          kind: OrderEventKind.PAYMENT_UPDATED,
          message: note?.slice(0, 400) ?? 'Cash collected on delivery.',
          actorId: actor.actorId,
        },
      });

      return tx.order.findUniqueOrThrow({ where: { id: updated.id }, include: ORDER_INCLUDE });
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'order.cod_collected',
      entityType: 'order',
      entityId: id,
      metadata: { orderNumber: order.orderNumber, amountPaise },
      ipAddress: actor.ipAddress,
    });

    return toOrderDto(order);
  }

  // -------------------------------------------------------------------------

  /** The order as the confirmation email needs it. */
  /**
   * The two checks that keep parcels from coming back unpaid.
   *
   * A customer whose parcel was returned before, or who already has several
   * cash orders on the way, is asked to pay online. Both say the same thing:
   * a different message would tell a stranger typing somebody's number what
   * that person had ordered.
   */
  private async assertCashAllowed(email: string, phone: string): Promise<void> {
    const limit = Number(this.config.get('COD_OPEN_ORDER_LIMIT') ?? DEFAULT_OPEN_CASH_ORDERS);

    const [returned, open] = await Promise.all([
      this.prisma.order.count({
        where: {
          OR: [{ contactEmail: email }, { contactPhone: phone }],
          shipments: { some: { status: ShipmentStatus.RTO } },
        },
      }),
      this.prisma.order.count({
        where: {
          contactPhone: phone,
          paymentMethod: PaymentMethod.COD,
          status: {
            in: [OrderStatus.CONFIRMED, OrderStatus.PROCESSING, OrderStatus.DISPATCHED],
          },
        },
      }),
    ]);

    if (returned > 0 || open >= limit) {
      throw new BadRequestException(
        'Cash on delivery is not available for this order. Please pay online instead.',
      );
    }
  }

  private mailOrder(order: OrderWithDetail, trackingToken: string | null): MailOrder {
    return {
      orderNumber: order.orderNumber,
      orderUrl: orderLink(this.siteUrl, order.orderNumber, trackingToken),
      paymentMethod: order.paymentMethod,
      isPaid: order.paymentStatus === PaymentStatus.PAID,
      items: order.items.map((item) => ({
        productName: item.productName,
        size: item.size,
        colorName: item.colorName,
        quantity: item.quantity,
        lineTotalPaise: item.lineTotalPaise,
      })),
      subtotalPaise: order.subtotalPaise,
      shippingPaise: order.shippingPaise,
      isExpress: order.deliverySpeed === DeliverySpeed.EXPRESS,
      codFeePaise: order.codFeePaise,
      discountPaise: order.discountPaise,
      couponCode: order.couponCode,
      totalPaise: order.totalPaise,
      shipTo: {
        fullName: order.shipFullName,
        line1: order.shipLine1,
        city: order.shipCity,
        state: order.shipState,
        postalCode: order.shipPostalCode,
      },
      estimatedMinDays: order.estimatedMinDays,
      estimatedMaxDays: order.estimatedMaxDays,
    };
  }

  private get siteUrl(): string {
    return this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');
  }

  /**
   * Where the parcel goes.
   *
   * A saved address is re-read from the database rather than taken from the
   * request, so a customer cannot send someone else's address id and have it
   * accepted — and cannot send an id with edited contents either.
   */
  private async resolveAddress(dto: PlaceOrderDto, userId: string | null) {
    if (dto.addressId) {
      if (!userId) {
        throw new BadRequestException('Sign in to use a saved address, or enter one below.');
      }

      const saved = await this.addresses.mustOwn(userId, dto.addressId);

      return {
        addressId: saved.id,
        fullName: saved.fullName,
        phone: saved.phone,
        line1: saved.line1,
        line2: saved.line2,
        landmark: saved.landmark,
        city: saved.city,
        state: saved.state,
        postalCode: saved.postalCode,
      };
    }

    if (!dto.address) {
      throw new BadRequestException('A delivery address is required.');
    }

    return {
      addressId: null,
      fullName: dto.address.fullName.trim(),
      phone: normalisePhone(dto.address.phone),
      line1: dto.address.line1.trim(),
      line2: dto.address.line2?.trim() || null,
      landmark: dto.address.landmark?.trim() || null,
      city: dto.address.city.trim(),
      state: dto.address.state.trim(),
      postalCode: dto.address.postalCode.trim(),
    };
  }
}

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'Awaiting payment.',
  [OrderStatus.CONFIRMED]: 'Order confirmed.',
  [OrderStatus.PROCESSING]: 'Being prepared for dispatch.',
  [OrderStatus.DISPATCHED]: 'Handed to the courier.',
  [OrderStatus.DELIVERED]: 'Delivered.',
  [OrderStatus.CANCELLED]: 'Cancelled.',
  [OrderStatus.RETURNED]: 'Returned.',
};

/**
 * Where a customer opens their order.
 *
 * A guest's link carries the tracking token, which is the only thing that
 * proves the order is theirs — it exists only at placement, since only its
 * hash is stored. Later emails to a guest therefore point at /track-order.
 */
export function orderLink(
  siteUrl: string,
  orderNumber: string,
  trackingToken: string | null,
): string {
  return trackingToken
    ? `${siteUrl}/orders/${orderNumber}?token=${encodeURIComponent(trackingToken)}`
    : `${siteUrl}/orders/${orderNumber}`;
}

/** Drawn from the sequence the migration created, so two can never collide. */
async function nextOrderNumber(tx: TxClient): Promise<string> {
  const [row] = await tx.$queryRaw<Array<{ nextval: bigint }>>`
    SELECT nextval('orders_number_seq') AS nextval
  `;

  return formatOrderNumber(row?.nextval ?? 1n);
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function normalisePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, '').slice(-10);
}

function toOrderDto(order: OrderWithDetail): OrderDto {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    deliverySpeed: order.deliverySpeed,
    contactEmail: order.contactEmail,
    contactPhone: order.contactPhone,
    couponCode: order.couponCode,
    totals: {
      subtotalPaise: order.subtotalPaise,
      discountPaise: order.discountPaise,
      shippingPaise: order.shippingPaise,
      codFeePaise: order.codFeePaise,
      taxPaise: order.taxPaise,
      totalPaise: order.totalPaise,
      freeShippingApplied: order.shippingPaise === 0,
    },
    paidPaise: order.paidPaise,
    currency: order.currency,
    shippingAddress: {
      fullName: order.shipFullName,
      phone: order.shipPhone,
      line1: order.shipLine1,
      line2: order.shipLine2,
      landmark: order.shipLandmark,
      city: order.shipCity,
      state: order.shipState,
      postalCode: order.shipPostalCode,
      countryCode: order.shipCountry,
    },
    estimatedMinDays: order.estimatedMinDays,
    estimatedMaxDays: order.estimatedMaxDays,
    customerNote: order.customerNote,
    cancellationReason: order.cancellationReason,
    items: order.items.map((item) => ({
      id: item.id,
      variantId: item.variantId,
      productName: item.productName,
      productSlug: item.productSlug,
      sku: item.sku,
      size: item.size,
      colorName: item.colorName,
      colorHex: item.colorHex,
      imageUrl: item.imageUrl,
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
      lineTotalPaise: item.lineTotalPaise,
    })),
    // Staff-only notes never leave the dashboard.
    events: order.events
      .filter((event) => event.isCustomerVisible)
      .map((event) => ({
        id: event.id,
        kind: event.kind,
        message: event.message,
        createdAt: event.createdAt.toISOString(),
      })),
    tracking: toTracking(order),
    placedAt: order.placedAt.toISOString(),
    confirmedAt: order.confirmedAt?.toISOString() ?? null,
    cancelledAt: order.cancelledAt?.toISOString() ?? null,
    isCancellable: CUSTOMER_CANCELLABLE.includes(order.status),
  };
}

function toTracking(order: OrderWithDetail): OrderTrackingDto {
  const shipment = order.shipments?.[0];
  const when = (date: Date | null | undefined) => date?.toISOString() ?? null;

  return {
    packedAt: when(order.dispatch?.packedAt),
    shippedAt: when(shipment?.shippedAt ?? order.dispatch?.dispatchedAt),
    deliveredAt: when(shipment?.deliveredAt),
    expectedAt: when(shipment?.expectedAt),
    courierName: shipment?.courierName ?? null,
    trackingNumber: shipment?.trackingNumber ?? null,
    trackingUrl: shipment?.trackingUrl ?? null,
    updates: (shipment?.events ?? []).map((event) => ({
      id: event.id,
      status: event.status,
      description: event.description,
      location: event.location,
      occurredAt: event.occurredAt.toISOString(),
    })),
  };
}

function toSummaryDto(
  order: Prisma.OrderGetPayload<{ include: { items: true } }>,
): OrderSummaryDto {
  const first = order.items[0];

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    totalPaise: order.totalPaise,
    itemCount: order.items.reduce((total, item) => total + item.quantity, 0),
    placedAt: order.placedAt.toISOString(),
    firstItemImageUrl: first?.imageUrl ?? null,
    firstItemName: first?.productName ?? 'Order',
  };
}

export { toOrderDto, ORDER_INCLUDE, ALLOWED_TRANSITIONS, CUSTOMER_CANCELLABLE };

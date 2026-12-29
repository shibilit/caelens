import { createHash, timingSafeEqual } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  OrderEventKind,
  OrderStatus,
  PaymentAttemptStatus,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  RefundStatus,
  ReservationStatus,
} from '@caelens/database';
import { PREPAID_HOLD_MAX_MINUTES, PREPAID_HOLD_MINUTES, formatPaise } from '@caelens/shared';

import { ConfigService } from '@nestjs/config';

import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { paymentReceivedMail, paymentRefundedMail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import { ReservationsService } from '../orders/reservations.service';
import { lockOrder, type TxClient } from '../orders/tx';
import { RazorpayClient, type GatewayPayment } from './razorpay.client';
import { verifyCheckoutSignature } from './signature';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

export interface CheckoutSession {
  /** Publishable. Safe to hand to the browser; the secret never leaves here. */
  keyId: string;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  orderNumber: string;
  /** Prefilled on the Razorpay form so the customer types less. */
  contactEmail: string;
  contactPhone: string;
}

export interface PaymentCheck {
  status: PaymentStatus;
  orderStatus: OrderStatus;
  orderNumber: string;
}

/** A payment row that was started but never got a gateway order id. */
const STALE_PLACEHOLDER_MS = 30_000;

/** Most recent gateway orders asked about when someone presses "check my payment". */
const MAX_GATEWAY_ORDERS_PER_CHECK = 5;

/** What happened inside the transaction that applies a gateway payment. */
interface Applied {
  /** A refund row that must now be sent to the gateway. */
  refundId: string | null;
  /** Why it is being refunded, in words for the customer. */
  refundReason: string | null;
  /** Set when this delivery is the one that moved the order to paid. */
  newlyPaid: {
    contactEmail: string;
    orderNumber: string;
    userId: string | null;
    totalPaise: number;
  } | null;
  /** The gateway's figures disagree with ours. Nothing was settled. */
  mismatch: { orderNumber: string; orderId: string } | null;
}

/**
 * Money, from the gateway's point of view.
 *
 * The rule the whole module is built around (PRD §7.1 step 9): an order
 * becomes paid because the gateway said so in a way we verified, and never
 * because a browser asked nicely. Three things can carry that confirmation —
 * the signed Checkout callback, a signed webhook, and the customer (or staff)
 * asking us to go and look — and all of them end up in the same place:
 * `applyGatewayPayment`, which re-reads the payment from the gateway's own API
 * rather than believing any message's figures.
 *
 * Everything that changes an order's money takes turns on that order first
 * (`lockOrder`), so a callback, three webhooks and a double-clicked button
 * cannot each act on a picture of the order that another has already changed.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpay: RazorpayClient,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly reservations: ReservationsService,
  ) {}

  // -------------------------------------------------------------------------
  // Starting a payment
  // -------------------------------------------------------------------------

  /**
   * Opens — or reopens — a gateway order for an unpaid prepaid order.
   *
   * Three things keep this from charging anyone twice:
   *
   *   1. The order is locked, so two requests (a double click, two tabs) take
   *      turns rather than both seeing "no payment open yet".
   *   2. An open gateway order for the right amount is reused. A customer who
   *      refreshes the payment page gets the same one back.
   *   3. The database allows one open payment per order, so even if 1 and 2
   *      were somehow bypassed the second insert is refused.
   *
   * The row is written *before* the gateway is called and the lock is dropped
   * before the network call, so a slow gateway never holds up other shoppers.
   *
   * Starting a payment also renews the stock hold, up to a ceiling, so a
   * customer who is part-way through their bank's page is not cut off.
   */
  async startCheckout(
    orderNumber: string,
    userId: string | null,
    proof: { trackingToken?: string; contactEmail?: string } = {},
  ): Promise<CheckoutSession> {
    if (!this.razorpay.isConfigured) {
      throw new ServiceUnavailableException(
        'Online payment is not set up yet. Choose cash on delivery.',
      );
    }

    const order = await this.prisma.order.findFirst({ where: { orderNumber } });

    // One answer for "no such order" and "not yours": telling them apart would
    // let anyone walk the order numbers to find which exist.
    if (!order || !ownsOrder(order, userId, proof)) {
      throw new NotFoundException('Order not found');
    }

    if (order.paymentMethod !== PaymentMethod.PREPAID) {
      throw new BadRequestException('This is a cash-on-delivery order; there is nothing to pay.');
    }

    const claim = await this.prisma.$transaction(
      async (tx) => {
        await lockOrder(tx, order.id);

        // Read again under the lock: this is the picture nobody else can change.
        const current = await tx.order.findUniqueOrThrow({
          where: { id: order.id },
          include: { payments: { orderBy: { createdAt: 'desc' } } },
        });

        if (current.paymentStatus === PaymentStatus.PAID) {
          throw new BadRequestException('This order has already been paid.');
        }

        if (current.status === OrderStatus.CANCELLED) {
          throw new BadRequestException('This order was cancelled.');
        }

        // Money may already have moved: authorised by the bank and waiting to
        // be collected, or collected and still being applied. Opening another
        // payment now is how a customer gets charged twice.
        if (
          current.payments.some(
            (payment) =>
              payment.status === PaymentAttemptStatus.AUTHORIZED ||
              payment.status === PaymentAttemptStatus.CAPTURED,
          )
        ) {
          throw new ConflictException(
            'A payment for this order has already been received and is being confirmed. Use "Check my payment" in a moment.',
          );
        }

        const now = new Date();
        const ceiling = new Date(current.placedAt.getTime() + PREPAID_HOLD_MAX_MINUTES * 60_000);
        let unavailable: string | null = null;

        if (now >= ceiling) {
          unavailable =
            'This order was not paid in time and has been released. Please order again.';
        } else {
          const renewed = new Date(
            Math.min(now.getTime() + PREPAID_HOLD_MINUTES * 60_000, ceiling.getTime()),
          );

          // Takes the stock back if the hold had lapsed — and says no if it
          // has been sold in the meantime, *before* any money is asked for.
          const held = await this.reservations.reacquire(tx, current.id, renewed);

          if (held === 'SOLD_OUT') {
            unavailable =
              'Sorry, something in this order sold out before it was paid for. Nothing has been charged.';
          }
        }

        if (unavailable) {
          await this.cancelUnpaid(tx, current.id, unavailable);
          return { kind: 'unavailable', unavailable } as const;
        }

        // A gateway order already open for the right amount is reused. If the
        // total has since changed the old one is abandoned, because paying an
        // out-of-date figure is worse than starting again.
        const open = current.payments.find(
          (payment) =>
            payment.status === PaymentAttemptStatus.CREATED &&
            payment.amountPaise === current.totalPaise,
        );

        if (open?.providerOrderId) {
          return {
            kind: 'session',
            session: this.session(current, open.providerOrderId, open.amountPaise),
          } as const;
        }

        if (open) {
          // Another request has made the row and not yet heard back from the
          // gateway. Wait for it rather than opening a second one — unless it
          // has been sitting there so long that it plainly died.
          if (now.getTime() - open.createdAt.getTime() < STALE_PLACEHOLDER_MS) {
            throw new ConflictException(
              'Your payment is being opened. Please wait a moment and try again.',
            );
          }

          await tx.payment.update({ where: { id: open.id }, data: { createdAt: now } });
          return {
            kind: 'open',
            placeholderId: open.id,
            attempt: current.payments.length,
            current,
          } as const;
        }

        const created = await tx.payment.create({
          data: {
            orderId: current.id,
            provider: PaymentProvider.RAZORPAY,
            status: PaymentAttemptStatus.CREATED,
            amountPaise: current.totalPaise,
            currency: current.currency,
          },
        });

        return {
          kind: 'open',
          placeholderId: created.id,
          attempt: current.payments.length + 1,
          current,
        } as const;
      },
      { timeout: 15_000 },
    );

    if (claim.kind === 'unavailable') throw new BadRequestException(claim.unavailable);
    if (claim.kind === 'session') return claim.session;

    let gatewayOrderId: string;

    try {
      const gatewayOrder = await this.razorpay.createOrder({
        amountPaise: claim.current.totalPaise,
        currency: claim.current.currency,
        // A label for the Razorpay dashboard. Later attempts are numbered so a
        // retry after a declined payment is never mistaken for a duplicate.
        receipt: claim.attempt > 1 ? `${orderNumber}-${claim.attempt}` : orderNumber,
        notes: { orderNumber },
      });

      gatewayOrderId = gatewayOrder.id;
    } catch (error) {
      // Nothing was opened at the gateway, so the placeholder must not block
      // the next try.
      await this.prisma.payment.deleteMany({
        where: { id: claim.placeholderId, providerOrderId: null },
      });

      throw error;
    }

    await this.prisma.payment.update({
      where: { id: claim.placeholderId },
      data: { providerOrderId: gatewayOrderId },
    });

    return this.session(claim.current, gatewayOrderId, claim.current.totalPaise);
  }

  // -------------------------------------------------------------------------
  // Confirming a payment
  // -------------------------------------------------------------------------

  /**
   * Handles the browser coming back from Checkout.
   *
   * The signature proves the caller holds a payment id that the gateway paired
   * with *our* order id — note that the order id used in the check is read
   * from our own table, never taken from the request, because a caller who
   * supplied both halves could sign a pair of their own.
   *
   * Even once that passes, the figures are not taken from the request. The
   * payment is re-read from the gateway and that answer is what is recorded.
   */
  async confirmFromCheckout(input: {
    razorpayPaymentId: string;
    razorpaySignature: string;
    orderNumber: string;
  }): Promise<{ status: PaymentStatus; orderNumber: string }> {
    const order = await this.prisma.order.findUnique({
      where: { orderNumber: input.orderNumber },
      include: { payments: { orderBy: { createdAt: 'desc' }, take: MAX_GATEWAY_ORDERS_PER_CHECK } },
    });

    if (!order) throw new NotFoundException('Order not found');

    // Every gateway order this order has had, not just the newest: a customer
    // who left a payment window open and paid on it later has paid against an
    // older one, and that payment is just as real.
    const gatewayOrderIds = order.payments
      .map((payment) => payment.providerOrderId)
      .filter((id): id is string => id !== null);

    if (gatewayOrderIds.length === 0) {
      throw new BadRequestException('No payment was started for this order.');
    }

    const secret = this.razorpay.checkoutSecret;
    if (!secret) throw new ServiceUnavailableException('Online payment is not configured.');

    const valid = gatewayOrderIds.some((gatewayOrderId) =>
      verifyCheckoutSignature(
        { orderId: gatewayOrderId, paymentId: input.razorpayPaymentId },
        input.razorpaySignature,
        secret,
      ),
    );

    if (!valid) {
      // Worth a loud log: a bad signature is either a bug in the integration
      // or somebody trying it on, and both deserve looking at.
      this.logger.warn(
        `Rejected a Checkout callback for ${order.orderNumber}: signature did not verify`,
      );

      await this.audit.record({
        action: 'payment.signature_rejected',
        entityType: 'order',
        entityId: order.id,
        metadata: { orderNumber: order.orderNumber, source: 'checkout_callback' },
      });

      throw new BadRequestException('We could not verify that payment. Nothing has been charged.');
    }

    const gatewayPayment = await this.razorpay.getPayment(input.razorpayPaymentId);
    await this.applyGatewayPayment(gatewayPayment, 'checkout_callback');

    const refreshed = await this.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { paymentStatus: true, orderNumber: true },
    });

    return { status: refreshed.paymentStatus, orderNumber: refreshed.orderNumber };
  }

  /**
   * "I paid — check it": the customer asking us to go and look.
   *
   * For the customer who paid and then lost their connection, closed the tab,
   * or whose webhook has not arrived. Nothing here trusts the caller about the
   * payment: they only prove the order is theirs, and the answer comes from
   * asking the gateway what happened to each gateway order we opened for it.
   */
  async verifyForCustomer(
    orderNumber: string,
    userId: string | null,
    proof: { trackingToken?: string; contactEmail?: string } = {},
  ): Promise<PaymentCheck> {
    const order = await this.prisma.order.findFirst({ where: { orderNumber } });

    if (!order || !ownsOrder(order, userId, proof)) {
      throw new NotFoundException('Order not found');
    }

    return this.syncWithGateway(order.id);
  }

  /** The same check, for staff looking at an order that is stuck unpaid. */
  async verifyForStaff(orderId: string, actor: ActorContext): Promise<PaymentCheck> {
    const result = await this.syncWithGateway(orderId);

    await this.audit.record({
      actorId: actor.actorId,
      action: 'payment.rechecked',
      entityType: 'order',
      entityId: orderId,
      metadata: { orderNumber: result.orderNumber, status: result.status },
      ipAddress: actor.ipAddress,
    });

    return result;
  }

  private async syncWithGateway(orderId: string): Promise<PaymentCheck> {
    if (!this.razorpay.isConfigured) {
      throw new ServiceUnavailableException('Online payment is not configured.');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { payments: { orderBy: { createdAt: 'desc' }, take: MAX_GATEWAY_ORDERS_PER_CHECK } },
    });

    if (!order) throw new NotFoundException('Order not found');

    if (order.paymentMethod === PaymentMethod.PREPAID) {
      // Oldest first, so a failed attempt is never applied on top of the
      // success that followed it.
      const gatewayOrderIds = order.payments
        .map((payment) => payment.providerOrderId)
        .filter((id): id is string => id !== null)
        .reverse();

      for (const gatewayOrderId of gatewayOrderIds) {
        const attempts = await this.razorpay.getOrderPayments(gatewayOrderId);

        for (const attempt of attempts) {
          // Same path as a webhook: idempotent, so asking again changes nothing.
          await this.applyGatewayPayment(attempt, 'verify');
        }
      }
    }

    const refreshed = await this.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { paymentStatus: true, status: true, orderNumber: true },
    });

    return {
      status: refreshed.paymentStatus,
      orderStatus: refreshed.status,
      orderNumber: refreshed.orderNumber,
    };
  }

  // -------------------------------------------------------------------------
  // Applying what the gateway says
  // -------------------------------------------------------------------------

  /**
   * Records what the gateway says about a payment, whatever told us to look.
   *
   * Idempotent on purpose: the Checkout callback, one or more webhooks and the
   * "check my payment" button all arrive describing the same payment, in no
   * guaranteed order, and each of them runs this. Applying it twice must change
   * nothing the second time.
   *
   * Beyond recording, this is where three things that cost real money are
   * decided, all under the order's lock:
   *
   *   - **The amount.** A capture only settles an order if it is for exactly
   *     what the order costs, in the same currency. Anything else is recorded
   *     and left for a person.
   *   - **The stock.** A payment that arrives after the hold lapsed takes the
   *     stock back if there is any. If it has sold, the order is cancelled and
   *     the money is returned, rather than promising a piece that is not there.
   *   - **The duplicate.** If the order is already paid (or was cancelled), a
   *     further capture is not kept: it is refunded.
   */
  async applyGatewayPayment(received: GatewayPayment, source: string): Promise<void> {
    if (!received.order_id) {
      this.logger.warn(`Gateway payment ${received.id} has no order; ignoring`);
      return;
    }

    const gateway = await this.captureIfAuthorized(received);

    const applied = await this.prisma.$transaction(
      async (tx): Promise<Applied | null> => {
        const found = await tx.payment.findFirst({
          where: { providerOrderId: gateway.order_id },
          select: { id: true, orderId: true },
        });

        if (!found) {
          this.logger.warn(`No payment row for gateway order ${gateway.order_id}; ignoring`);
          return null;
        }

        await lockOrder(tx, found.orderId);

        const payment = await tx.payment.findUniqueOrThrow({
          where: { id: found.id },
          include: { order: true },
        });
        const order = payment.order;
        const result: Applied = {
          refundId: null,
          refundReason: null,
          newlyPaid: null,
          mismatch: null,
        };

        // A late "failed" for an earlier attempt must not undo a capture that
        // has already landed on this gateway order.
        if (
          payment.capturedPaise > 0 &&
          payment.providerPaymentId !== gateway.id &&
          !gateway.captured
        ) {
          this.logger.log(
            `Ignoring ${gateway.status} payment ${gateway.id}: ${payment.providerPaymentId} was already captured on this order`,
          );
          return result;
        }

        const capturedPaise = gateway.captured ? gateway.amount : 0;
        const status = mapStatus(gateway);

        await tx.payment.update({
          where: { id: payment.id },
          data: {
            providerPaymentId: gateway.id,
            status,
            method: gateway.method,
            capturedPaise,
            refundedPaise: gateway.amount_refunded ?? payment.refundedPaise,
            failureReason: gateway.error_description ?? null,
            authorizedAt:
              status === PaymentAttemptStatus.AUTHORIZED || gateway.captured
                ? (payment.authorizedAt ?? new Date())
                : payment.authorizedAt,
            capturedAt: gateway.captured ? (payment.capturedAt ?? new Date()) : payment.capturedAt,
            failedAt:
              status === PaymentAttemptStatus.FAILED
                ? (payment.failedAt ?? new Date())
                : payment.failedAt,
          },
        });

        // The figures are checked against our own order, never taken on trust.
        // The gateway order was created for exactly the order's total, so any
        // disagreement means a bug or tampering — and neither may settle it.
        const amountMatches =
          gateway.amount === payment.amountPaise &&
          gateway.currency === payment.currency &&
          payment.amountPaise === order.totalPaise &&
          payment.currency === order.currency;

        if (!amountMatches && (gateway.captured || status === PaymentAttemptStatus.AUTHORIZED)) {
          await tx.orderEvent.create({
            data: {
              orderId: order.id,
              kind: OrderEventKind.PAYMENT_UPDATED,
              message: `Payment ${gateway.id} is for ${formatPaise(gateway.amount)} but the order is ${formatPaise(order.totalPaise)}. It has not been applied.`,
              isCustomerVisible: false,
            },
          });

          result.mismatch = { orderNumber: order.orderNumber, orderId: order.id };
          return result;
        }

        if (status === PaymentAttemptStatus.FAILED) {
          // Said once, not once for every message that mentions the failure.
          if (payment.status !== PaymentAttemptStatus.FAILED && order.paidPaise === 0) {
            await tx.orderEvent.create({
              data: {
                orderId: order.id,
                kind: OrderEventKind.PAYMENT_UPDATED,
                message: 'The payment attempt did not go through. You can try again.',
              },
            });
          }

          return result;
        }

        if (!gateway.captured) return result;

        // -- A capture: whose is it, and is the order still able to use it? --

        // The earliest capture on an order is the payment that pays for it.
        // Any later one is a second payment for the same goods. Decided from
        // the rows rather than remembered, so every delivery of the same news
        // reaches the same answer.
        const [winner] = await tx.payment.findMany({
          where: { orderId: order.id, capturedPaise: { gt: 0 } },
          orderBy: [{ capturedAt: 'asc' }, { id: 'asc' }],
          take: 1,
        });

        if (winner && winner.id !== payment.id) {
          result.refundReason =
            'A second payment was received for an order that had already been paid, so it is being returned.';
          result.refundId = await this.planRefund(
            tx,
            payment.id,
            order.id,
            capturedPaise,
            result.refundReason,
          );
          return result;
        }

        if (order.status === OrderStatus.CANCELLED) {
          await this.recordMoneyReceived(tx, order.id, capturedPaise);

          result.refundReason =
            'Your payment arrived after this order had been cancelled, so it is being returned.';
          result.refundId = await this.planRefund(
            tx,
            payment.id,
            order.id,
            capturedPaise,
            result.refundReason,
          );
          return result;
        }

        if (order.paymentStatus === PaymentStatus.PAID) return result;

        const needsStock =
          capturedPaise >= order.totalPaise &&
          (order.status === OrderStatus.PENDING || order.status === OrderStatus.CONFIRMED);

        if (needsStock) {
          const held = await this.reservations.reacquire(tx, order.id, null);

          if (held === 'SOLD_OUT') {
            await this.recordMoneyReceived(tx, order.id, capturedPaise);
            await this.cancelUnpaid(
              tx,
              order.id,
              'An item sold out before the payment arrived, so the order was cancelled and the payment is being returned.',
            );

            result.refundReason =
              'An item in this order sold out before your payment arrived, so the order was cancelled and your payment is being returned.';
            result.refundId = await this.planRefund(
              tx,
              payment.id,
              order.id,
              capturedPaise,
              result.refundReason,
            );
            return result;
          }
        }

        const settled = await this.markOrderPaid(tx, order.id, capturedPaise, order.totalPaise);
        if (settled) {
          result.newlyPaid = {
            contactEmail: order.contactEmail,
            orderNumber: order.orderNumber,
            userId: order.userId,
            totalPaise: order.totalPaise,
          };
        }

        return result;
      },
      { timeout: 20_000 },
    );

    this.logger.log(`Applied gateway payment ${gateway.id} (${gateway.status}) from ${source}`);

    if (!applied) return;

    if (applied.mismatch) {
      this.logger.error(
        `Gateway payment ${gateway.id} (${formatPaise(gateway.amount)}) does not match order ${applied.mismatch.orderNumber}; left for a person to look at`,
      );

      await this.audit.record({
        action: 'payment.amount_mismatch',
        entityType: 'order',
        entityId: applied.mismatch.orderId,
        metadata: {
          orderNumber: applied.mismatch.orderNumber,
          gatewayPaymentId: gateway.id,
          gatewayAmountPaise: gateway.amount,
          gatewayCurrency: gateway.currency,
        },
      });
    }

    if (applied.refundId) {
      await this.sendRefundToGateway(applied.refundId, applied.refundReason ?? 'Refund');
    }

    // Sent once: only the delivery that actually moved the order to paid gets
    // here, so a callback and three webhooks about the same payment produce
    // one email, not four. The idempotency key covers a retry of that one.
    if (applied.newlyPaid) {
      await this.mail.send({
        to: applied.newlyPaid.contactEmail,
        idempotencyKey: `payment-received-${applied.newlyPaid.orderNumber}`,
        ...paymentReceivedMail({
          orderNumber: applied.newlyPaid.orderNumber,
          // A guest has no session, and their tracking token is not stored —
          // only its hash — so their link is the lookup page.
          orderUrl: applied.newlyPaid.userId
            ? `${this.siteUrl}/orders/${applied.newlyPaid.orderNumber}`
            : `${this.siteUrl}/track-order`,
          totalPaise: applied.newlyPaid.totalPaise,
        }),
      });
    }
  }

  /**
   * Captures a payment the bank has authorised but nobody has collected.
   *
   * Left alone, an authorised payment is returned to the customer by the bank
   * after a few days and the order never gets paid. It is captured only when it
   * is for exactly the order's amount and the order has not been cancelled.
   * If the capture fails the authorised payment is applied as it stands, and
   * the next message about it tries again.
   */
  private async captureIfAuthorized(gateway: GatewayPayment): Promise<GatewayPayment> {
    if (gateway.captured || gateway.status !== 'authorized' || !gateway.order_id) return gateway;

    const payment = await this.prisma.payment.findFirst({
      where: { providerOrderId: gateway.order_id },
      include: { order: { select: { status: true, totalPaise: true, currency: true } } },
    });

    if (
      !payment ||
      payment.order.status === OrderStatus.CANCELLED ||
      gateway.amount !== payment.amountPaise ||
      gateway.amount !== payment.order.totalPaise ||
      gateway.currency !== payment.currency
    ) {
      return gateway;
    }

    try {
      return await this.razorpay.capture(gateway.id, payment.amountPaise, payment.currency);
    } catch (error) {
      this.logger.warn(
        `Could not capture ${gateway.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return gateway;
    }
  }

  /**
   * Marks an order paid, and only then confirms it.
   *
   * A prepaid order sits at PENDING holding stock on a timer. Payment is what
   * turns it into a real order, so this is also where the hold stops being
   * temporary — otherwise a paid order could quietly lose its stock ten
   * minutes later.
   */
  private async markOrderPaid(
    tx: TxClient,
    orderId: string,
    capturedPaise: number,
    totalPaise: number,
  ): Promise<boolean> {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });

    // Already settled by an earlier delivery of the same news.
    if (order.paymentStatus === PaymentStatus.PAID) return false;

    const fullyPaid = capturedPaise >= totalPaise;

    await tx.order.update({
      where: { id: orderId },
      data: {
        paidPaise: capturedPaise,
        paymentStatus: fullyPaid ? PaymentStatus.PAID : PaymentStatus.PENDING,
        // Only a full payment confirms the order. A short capture is something
        // for a person to look at, not something to send to the supplier.
        ...(fullyPaid && order.status === OrderStatus.PENDING
          ? { status: OrderStatus.CONFIRMED, confirmedAt: order.confirmedAt ?? new Date() }
          : {}),
      },
    });

    if (fullyPaid) {
      await tx.inventoryReservation.updateMany({
        where: { orderId, status: ReservationStatus.HELD },
        data: { expiresAt: null },
      });
    }

    await tx.orderEvent.create({
      data: {
        orderId,
        kind: fullyPaid ? OrderEventKind.CONFIRMED : OrderEventKind.PAYMENT_UPDATED,
        message: fullyPaid
          ? 'Payment received. Your order is confirmed.'
          : 'Part of the payment was received. We are looking into it.',
        ...(fullyPaid ? { toStatus: OrderStatus.CONFIRMED } : {}),
      },
    });

    return fullyPaid;
  }

  /** Notes that money arrived for an order that cannot use it, before it is returned. */
  private async recordMoneyReceived(
    tx: TxClient,
    orderId: string,
    capturedPaise: number,
  ): Promise<void> {
    await tx.order.update({
      where: { id: orderId },
      data: { paidPaise: capturedPaise, paymentStatus: PaymentStatus.PAID },
    });
  }

  /** Cancels an order that was never paid for, and lets go of its stock. */
  private async cancelUnpaid(tx: TxClient, orderId: string, reason: string): Promise<void> {
    const current = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (current.status === OrderStatus.CANCELLED) return;

    await this.reservations.release(tx, orderId, reason);

    await tx.order.update({
      where: { id: orderId },
      data: {
        status: OrderStatus.CANCELLED,
        cancelledAt: new Date(),
        cancellationReason: reason.slice(0, 300),
      },
    });

    await tx.orderEvent.create({
      data: {
        orderId,
        kind: OrderEventKind.CANCELLED,
        message: reason.slice(0, 400),
        fromStatus: current.status,
        toStatus: OrderStatus.CANCELLED,
      },
    });
  }

  // -------------------------------------------------------------------------
  // Refunds
  // -------------------------------------------------------------------------

  /**
   * Returns money to a customer.
   *
   * The order is locked while the amount is worked out, and amounts already
   * asked for (even ones the gateway has not confirmed yet) are subtracted
   * first, so two staff pressing Refund at the same moment cannot each be told
   * the full amount is still there.
   *
   * The row is written before the gateway is called, so a request that times
   * out leaves a PENDING refund somebody can see and chase rather than a
   * silent maybe. Its id is also the idempotency key, which is what makes a
   * retry join the original instead of refunding twice.
   */
  async refund(
    orderId: string,
    input: { amountPaise?: number; reason?: string; returnId?: string },
    actor: ActorContext,
  ) {
    const { refund, orderNumber } = await this.prisma.$transaction(
      async (tx) => {
        await lockOrder(tx, orderId);

        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { payments: { orderBy: [{ capturedAt: 'asc' }, { id: 'asc' }] } },
        });

        if (!order) throw new NotFoundException('Order not found');

        const live = await tx.refund.groupBy({
          by: ['paymentId'],
          where: { orderId, status: { in: [RefundStatus.PENDING, RefundStatus.PROCESSED] } },
          _sum: { amountPaise: true },
        });
        const alreadyAsked = new Map(live.map((row) => [row.paymentId, row._sum.amountPaise ?? 0]));

        const candidates = order.payments
          .filter(
            (payment) =>
              payment.capturedPaise > 0 &&
              (payment.status === PaymentAttemptStatus.CAPTURED ||
                payment.status === PaymentAttemptStatus.PARTIALLY_REFUNDED),
          )
          .map((payment) => ({
            payment,
            refundable: payment.capturedPaise - (alreadyAsked.get(payment.id) ?? 0),
          }))
          .filter((candidate) => candidate.refundable > 0);

        const target = candidates[0];

        if (!target) {
          throw new BadRequestException(
            order.paymentMethod === PaymentMethod.COD
              ? 'Cash orders are refunded outside the gateway. Record it as a note.'
              : 'There is no captured payment on this order to refund.',
          );
        }

        const amountPaise = input.amountPaise ?? target.refundable;

        if (amountPaise <= 0) throw new BadRequestException('Enter an amount to refund.');

        if (amountPaise > target.refundable) {
          throw new BadRequestException(
            `Only ${(target.refundable / 100).toFixed(2)} is left to refund on this payment.`,
          );
        }

        const refund = await tx.refund.create({
          data: {
            paymentId: target.payment.id,
            orderId: order.id,
            returnId: input.returnId ?? null,
            amountPaise,
            reason: input.reason?.slice(0, 300) ?? null,
            actorId: actor.actorId,
          },
        });

        return { refund, orderNumber: order.orderNumber };
      },
      { timeout: 15_000 },
    );

    await this.sendRefundToGateway(refund.id, input.reason ?? 'Refund', { rethrow: true });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'payment.refunded',
      entityType: 'order',
      entityId: orderId,
      metadata: { orderNumber, amountPaise: refund.amountPaise, reason: input.reason },
      ipAddress: actor.ipAddress,
    });

    return this.prisma.refund.findUniqueOrThrow({ where: { id: refund.id } });
  }

  /**
   * Writes the refund row for a payment we are not keeping.
   *
   * Returns the id to send to the gateway, or null when there is nothing to
   * do: a refund for this payment is already on its way, or has gone through.
   * That is what makes a callback, a webhook and a "check my payment" all
   * arriving together produce one refund, not three.
   */
  private async planRefund(
    tx: TxClient,
    paymentId: string,
    orderId: string,
    amountPaise: number,
    reason: string,
  ): Promise<string | null> {
    const existing = await tx.refund.findFirst({
      where: { paymentId, status: { in: [RefundStatus.PENDING, RefundStatus.PROCESSED] } },
    });

    if (existing) {
      // Written earlier but never sent (the gateway call did not complete):
      // send it again, under the same id, which the gateway treats as the same
      // request.
      return existing.status === RefundStatus.PENDING && !existing.providerRefundId
        ? existing.id
        : null;
    }

    const refund = await tx.refund.create({
      data: { paymentId, orderId, amountPaise, reason: reason.slice(0, 300), actorId: null },
    });

    await tx.orderEvent.create({
      data: {
        orderId,
        kind: OrderEventKind.PAYMENT_UPDATED,
        message: reason.slice(0, 400),
      },
    });

    await this.applyRefundTotals(tx, paymentId, orderId);

    return refund.id;
  }

  /**
   * Sends a refund row to the gateway and records the answer.
   *
   * For a refund a person asked for, a failure is rethrown so they see it. For
   * one the system started there is nobody to tell at that moment, so it is
   * marked failed, logged loudly and left in the audit trail for staff.
   */
  private async sendRefundToGateway(
    refundId: string,
    reason: string,
    options: { rethrow?: boolean } = {},
  ): Promise<void> {
    const refund = await this.prisma.refund.findUniqueOrThrow({
      where: { id: refundId },
      include: { payment: true, order: true },
    });

    try {
      if (!refund.payment.providerPaymentId) {
        throw new BadRequestException('The payment has no gateway id to refund.');
      }

      const gatewayRefund = await this.razorpay.refund({
        paymentId: refund.payment.providerPaymentId,
        amountPaise: refund.amountPaise,
        refundId: refund.id,
        notes: { orderNumber: refund.order.orderNumber },
      });

      await this.prisma.$transaction(async (tx) => {
        await tx.refund.update({
          where: { id: refund.id },
          data: {
            providerRefundId: gatewayRefund.id,
            status: gatewayRefund.status === 'processed' ? 'PROCESSED' : 'PENDING',
            processedAt: gatewayRefund.status === 'processed' ? new Date() : null,
          },
        });

        await this.applyRefundTotals(tx, refund.paymentId, refund.orderId);
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';

      await this.prisma.$transaction(async (tx) => {
        await tx.refund.update({
          where: { id: refund.id },
          data: { status: RefundStatus.FAILED, failureReason: message.slice(0, 400) },
        });

        // The refund no longer counts, so the order's money status goes back
        // to what is true: the customer has still paid.
        await this.applyRefundTotals(tx, refund.paymentId, refund.orderId);
      });

      if (options.rethrow) throw error;

      this.logger.error(
        `Automatic refund for order ${refund.order.orderNumber} failed and needs a person: ${message}`,
      );

      await this.audit.record({
        action: 'payment.auto_refund_failed',
        entityType: 'order',
        entityId: refund.orderId,
        metadata: {
          orderNumber: refund.order.orderNumber,
          refundId: refund.id,
          reason,
          error: message,
        },
      });

      return;
    }

    // Tell the customer, for the refunds the shop started. (One staff asked
    // for is already known to them.)
    if (!options.rethrow) {
      await this.mail.send({
        to: refund.order.contactEmail,
        idempotencyKey: `payment-refunded-${refund.id}`,
        ...paymentRefundedMail({
          orderNumber: refund.order.orderNumber,
          orderUrl: refund.order.userId
            ? `${this.siteUrl}/orders/${refund.order.orderNumber}`
            : `${this.siteUrl}/track-order`,
          refundedPaise: refund.amountPaise,
          reason,
        }),
      });
    }

    // A refund staff asked for is audited by the caller, with who asked.
    if (!options.rethrow) {
      await this.audit.record({
        action: 'payment.auto_refunded',
        entityType: 'order',
        entityId: refund.orderId,
        metadata: {
          orderNumber: refund.order.orderNumber,
          refundId: refund.id,
          amountPaise: refund.amountPaise,
          reason,
        },
      });
    }
  }

  /**
   * Recomputes a payment's refunded total from its refund rows.
   *
   * Summing the rows rather than incrementing a counter means a webhook that
   * arrives twice, or out of order, cannot drift the total — the answer is
   * derived, not accumulated.
   *
   * The order's own money status is derived from *all* its payments, not just
   * this one: a duplicate payment being refunded must not make an order that
   * is properly paid look refunded.
   */
  async applyRefundTotals(tx: TxClient, paymentId: string, orderId: string): Promise<void> {
    const [{ _sum }, payment] = await Promise.all([
      tx.refund.aggregate({
        where: { paymentId, status: { in: [RefundStatus.PENDING, RefundStatus.PROCESSED] } },
        _sum: { amountPaise: true },
      }),
      tx.payment.findUniqueOrThrow({ where: { id: paymentId } }),
    ]);

    const refundedPaise = Math.min(_sum.amountPaise ?? 0, payment.capturedPaise);
    const fully = refundedPaise >= payment.capturedPaise && payment.capturedPaise > 0;

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        refundedPaise,
        status: fully
          ? PaymentAttemptStatus.REFUNDED
          : refundedPaise > 0
            ? PaymentAttemptStatus.PARTIALLY_REFUNDED
            : payment.status === PaymentAttemptStatus.REFUNDED ||
                payment.status === PaymentAttemptStatus.PARTIALLY_REFUNDED
              ? PaymentAttemptStatus.CAPTURED
              : payment.status,
      },
    });

    const [order, all] = await Promise.all([
      tx.order.findUniqueOrThrow({ where: { id: orderId } }),
      tx.payment.aggregate({
        where: { orderId },
        _sum: { capturedPaise: true, refundedPaise: true },
      }),
    ]);

    const captured = all._sum.capturedPaise ?? 0;
    const refunded = all._sum.refundedPaise ?? 0;
    const kept = captured - refunded;

    let paymentStatus = order.paymentStatus;

    if (captured > 0) {
      if (refunded === 0) {
        if (
          order.paymentStatus === PaymentStatus.REFUNDED ||
          order.paymentStatus === PaymentStatus.PARTIALLY_REFUNDED
        ) {
          paymentStatus = kept >= order.totalPaise ? PaymentStatus.PAID : PaymentStatus.PENDING;
        }
      } else if (kept <= 0) {
        paymentStatus = PaymentStatus.REFUNDED;
      } else if (kept >= order.totalPaise) {
        // What was returned was a duplicate; the order itself is still paid.
        paymentStatus = PaymentStatus.PAID;
      } else {
        paymentStatus = PaymentStatus.PARTIALLY_REFUNDED;
      }
    }

    if (paymentStatus !== order.paymentStatus) {
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus } });
    }
  }

  // -------------------------------------------------------------------------

  private get siteUrl(): string {
    return this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');
  }

  private session(
    order: { orderNumber: string; currency: string; contactEmail: string; contactPhone: string },
    gatewayOrderId: string,
    amountPaise: number,
  ): CheckoutSession {
    return {
      keyId: this.razorpay.publishableKeyId ?? '',
      gatewayOrderId,
      amountPaise,
      currency: order.currency,
      orderNumber: order.orderNumber,
      contactEmail: order.contactEmail,
      contactPhone: order.contactPhone,
    };
  }
}

/**
 * Whether the caller has shown the order is theirs.
 *
 * Signed in, it must be on their account. Otherwise they must hold either the
 * link token or the email the order was placed with, which is the same proof
 * order tracking asks for.
 */
export function ownsOrder(
  order: { userId: string | null; contactEmail: string; trackingTokenHash: string | null },
  userId: string | null,
  proof: { trackingToken?: string; contactEmail?: string },
): boolean {
  if (userId && order.userId === userId) return true;

  if (proof.trackingToken && order.trackingTokenHash) {
    const given = createHash('sha256').update(proof.trackingToken).digest();
    const stored = Buffer.from(order.trackingTokenHash, 'hex');
    if (given.length === stored.length && timingSafeEqual(given, stored)) return true;
  }

  if (proof.contactEmail) {
    const given = createHash('sha256').update(proof.contactEmail.trim().toLowerCase()).digest();
    const stored = createHash('sha256').update(order.contactEmail.toLowerCase()).digest();
    if (timingSafeEqual(given, stored)) return true;
  }

  return false;
}

/** The gateway's vocabulary, mapped onto ours. */
function mapStatus(gateway: GatewayPayment): PaymentAttemptStatus {
  if (gateway.status === 'failed') return PaymentAttemptStatus.FAILED;
  if (gateway.status === 'refunded') return PaymentAttemptStatus.REFUNDED;
  if (gateway.captured || gateway.status === 'captured') {
    // A partly refunded payment is still "captured" at the gateway.
    if ((gateway.amount_refunded ?? 0) >= gateway.amount && gateway.amount > 0) {
      return PaymentAttemptStatus.REFUNDED;
    }
    if ((gateway.amount_refunded ?? 0) > 0) return PaymentAttemptStatus.PARTIALLY_REFUNDED;
    return PaymentAttemptStatus.CAPTURED;
  }
  if (gateway.status === 'authorized') return PaymentAttemptStatus.AUTHORIZED;
  return PaymentAttemptStatus.CREATED;
}

export { mapStatus };
export type { Prisma };

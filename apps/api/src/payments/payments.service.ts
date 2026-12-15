import { createHash, timingSafeEqual } from 'node:crypto';

import {
  BadRequestException,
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
  ReservationStatus,
} from '@caelens/database';

import { ConfigService } from '@nestjs/config';

import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { paymentReceivedMail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import type { TxClient } from '../orders/tx';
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

/**
 * Money, from the gateway's point of view.
 *
 * The rule the whole module is built around (PRD §7.1 step 9): an order
 * becomes paid because the gateway said so in a way we verified, and never
 * because a browser asked nicely. Two things can carry that confirmation —
 * the signed Checkout callback and a signed webhook — and both end up in the
 * same place: `applyGatewayPayment`, which re-reads the payment from the
 * gateway's own API rather than believing either message's figures.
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
  ) {}

  /**
   * Opens — or reopens — a gateway order for an unpaid prepaid order.
   *
   * Reusing the existing gateway order on a retry is what stops a customer who
   * refreshes the payment page from ending up with two live gateway orders,
   * either of which could be paid.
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

    const order = await this.prisma.order.findFirst({
      where: { orderNumber },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });

    // One answer for "no such order" and "not yours": telling them apart would
    // let anyone walk the order numbers to find which exist.
    if (!order || !ownsOrder(order, userId, proof)) {
      throw new NotFoundException('Order not found');
    }

    if (order.paymentMethod !== PaymentMethod.PREPAID) {
      throw new BadRequestException('This is a cash-on-delivery order; there is nothing to pay.');
    }

    if (order.paymentStatus === PaymentStatus.PAID) {
      throw new BadRequestException('This order has already been paid.');
    }

    if (order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('This order was cancelled.');
    }

    // A gateway order already open for the right amount is reused. If the
    // total has since changed the old one is abandoned, because paying an
    // out-of-date figure is worse than starting again.
    const reusable = order.payments.find(
      (payment) =>
        payment.providerOrderId !== null &&
        payment.status === PaymentAttemptStatus.CREATED &&
        payment.amountPaise === order.totalPaise,
    );

    if (reusable?.providerOrderId) {
      return this.session(order, reusable.providerOrderId, reusable.amountPaise);
    }

    const gatewayOrder = await this.razorpay.createOrder({
      amountPaise: order.totalPaise,
      currency: order.currency,
      // Razorpay rejects a duplicate receipt, so our order number doubles as
      // an idempotency key at the gateway.
      receipt: order.orderNumber,
      notes: { orderNumber: order.orderNumber },
    });

    await this.prisma.payment.create({
      data: {
        orderId: order.id,
        provider: PaymentProvider.RAZORPAY,
        status: PaymentAttemptStatus.CREATED,
        providerOrderId: gatewayOrder.id,
        amountPaise: order.totalPaise,
        currency: order.currency,
      },
    });

    return this.session(order, gatewayOrder.id, order.totalPaise);
  }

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
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });

    if (!order) throw new NotFoundException('Order not found');

    const payment = order.payments.find((candidate) => candidate.providerOrderId !== null);
    if (!payment?.providerOrderId) {
      throw new BadRequestException('No payment was started for this order.');
    }

    const secret = this.razorpay.checkoutSecret;
    if (!secret) throw new ServiceUnavailableException('Online payment is not configured.');

    const valid = verifyCheckoutSignature(
      { orderId: payment.providerOrderId, paymentId: input.razorpayPaymentId },
      input.razorpaySignature,
      secret,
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
   * Records what the gateway says about a payment, whatever told us to look.
   *
   * Idempotent on purpose: the Checkout callback and one or more webhooks all
   * arrive describing the same payment, in no guaranteed order, and each of
   * them runs this. Applying it twice must change nothing the second time.
   */
  async applyGatewayPayment(gateway: GatewayPayment, source: string): Promise<void> {
    if (!gateway.order_id) {
      this.logger.warn(`Gateway payment ${gateway.id} has no order; ignoring`);
      return;
    }

    const newlyPaid = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { providerOrderId: gateway.order_id },
        include: { order: true },
      });

      if (!payment) {
        this.logger.warn(`No payment row for gateway order ${gateway.order_id}; ignoring`);
        return null;
      }

      // The amount is checked against our own order rather than taken on
      // trust. A capture for less than the total is not a paid order.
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

      let settled = false;
      if (status === PaymentAttemptStatus.CAPTURED) {
        settled = await this.markOrderPaid(
          tx,
          payment.orderId,
          capturedPaise,
          payment.order.totalPaise,
        );
      }

      if (status === PaymentAttemptStatus.FAILED && payment.order.paidPaise === 0) {
        await tx.orderEvent.create({
          data: {
            orderId: payment.orderId,
            kind: OrderEventKind.PAYMENT_UPDATED,
            message: 'The payment attempt did not go through. You can try again.',
          },
        });
      }

      return settled ? payment.order : null;
    });

    this.logger.log(`Applied gateway payment ${gateway.id} (${gateway.status}) from ${source}`);

    // Sent once: only the delivery that actually moved the order to paid gets
    // here, so a callback and three webhooks about the same payment produce
    // one email, not four. The idempotency key covers a retry of that one.
    if (newlyPaid) {
      const siteUrl = this.config
        .get<string>('SITE_URL', 'http://localhost:3000')
        .replace(/\/$/, '');

      await this.mail.send({
        to: newlyPaid.contactEmail,
        idempotencyKey: `payment-received-${newlyPaid.orderNumber}`,
        ...paymentReceivedMail({
          orderNumber: newlyPaid.orderNumber,
          // A guest has no session, and their tracking token is not stored —
          // only its hash — so their link is the lookup page.
          orderUrl: newlyPaid.userId
            ? `${siteUrl}/orders/${newlyPaid.orderNumber}`
            : `${siteUrl}/track-order`,
          totalPaise: newlyPaid.totalPaise,
        }),
      });
    }
  }

  /**
   * Marks an order paid, and only then confirms it.
   *
   * A prepaid order sits at PENDING holding stock on a timer. Payment is what
   * turns it into a real order, so this is also where the hold stops being
   * temporary — otherwise a paid order could quietly lose its stock thirty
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

  // -------------------------------------------------------------------------
  // Refunds
  // -------------------------------------------------------------------------

  /**
   * Returns money to a customer.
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
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });

    if (!order) throw new NotFoundException('Order not found');

    const payment = order.payments.find(
      (candidate) =>
        candidate.status === PaymentAttemptStatus.CAPTURED ||
        candidate.status === PaymentAttemptStatus.PARTIALLY_REFUNDED,
    );

    if (!payment) {
      throw new BadRequestException(
        order.paymentMethod === PaymentMethod.COD
          ? 'Cash orders are refunded outside the gateway. Record it as a note.'
          : 'There is no captured payment on this order to refund.',
      );
    }

    const refundable = payment.capturedPaise - payment.refundedPaise;
    const amountPaise = input.amountPaise ?? refundable;

    if (amountPaise <= 0) throw new BadRequestException('Enter an amount to refund.');

    if (amountPaise > refundable) {
      throw new BadRequestException(
        `Only ${(refundable / 100).toFixed(2)} is left to refund on this payment.`,
      );
    }

    const refund = await this.prisma.refund.create({
      data: {
        paymentId: payment.id,
        orderId: order.id,
        returnId: input.returnId ?? null,
        amountPaise,
        reason: input.reason?.slice(0, 300) ?? null,
        actorId: actor.actorId,
      },
    });

    try {
      const gatewayRefund = await this.razorpay.refund({
        paymentId: payment.providerPaymentId ?? '',
        amountPaise,
        refundId: refund.id,
        notes: { orderNumber: order.orderNumber },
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

        await this.applyRefundTotals(tx, payment.id, order.id);
      });
    } catch (error) {
      await this.prisma.refund.update({
        where: { id: refund.id },
        data: {
          status: 'FAILED',
          failureReason: error instanceof Error ? error.message.slice(0, 400) : 'Unknown error',
        },
      });

      throw error;
    }

    await this.audit.record({
      actorId: actor.actorId,
      action: 'payment.refunded',
      entityType: 'order',
      entityId: order.id,
      metadata: { orderNumber: order.orderNumber, amountPaise, reason: input.reason },
      ipAddress: actor.ipAddress,
    });

    return this.prisma.refund.findUniqueOrThrow({ where: { id: refund.id } });
  }

  /**
   * Recomputes a payment's refunded total from its refund rows.
   *
   * Summing the rows rather than incrementing a counter means a webhook that
   * arrives twice, or out of order, cannot drift the total — the answer is
   * derived, not accumulated.
   */
  async applyRefundTotals(tx: TxClient, paymentId: string, orderId: string): Promise<void> {
    const [{ _sum }, payment] = await Promise.all([
      tx.refund.aggregate({
        where: { paymentId, status: { in: ['PENDING', 'PROCESSED'] } },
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
            : payment.status,
      },
    });

    await tx.order.update({
      where: { id: orderId },
      data: {
        paymentStatus: fully ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
      },
    });
  }

  // -------------------------------------------------------------------------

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
  if (gateway.captured || gateway.status === 'captured') return PaymentAttemptStatus.CAPTURED;
  if (gateway.status === 'authorized') return PaymentAttemptStatus.AUTHORIZED;
  return PaymentAttemptStatus.CREATED;
}

export { mapStatus };
export type { Prisma };

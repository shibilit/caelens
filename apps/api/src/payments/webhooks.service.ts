import { Injectable, Logger } from '@nestjs/common';
import { Prisma, WebhookStatus } from '@caelens/database';

import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from './payments.service';
import { RazorpayClient, type GatewayPayment } from './razorpay.client';
import { verifyWebhookSignature } from './signature';

/** Events we act on. Anything else is recorded and deliberately ignored. */
const HANDLED = new Set([
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'order.paid',
  // Razorpay's refund event names are not in the pages that document the
  // signature flow, so these are best-effort: an unrecognised name is stored
  // and ignored rather than guessed at, and the refund totals are recomputed
  // from our own rows anyway.
  'refund.created',
  'refund.processed',
  'refund.failed',
]);

/** How long a stored-but-unfinished event is left alone before a retry may take it. */
const STALE_AFTER_MS = 60_000;

export type WebhookOutcome =
  | { accepted: true; status: WebhookStatus; duplicate: boolean }
  | { accepted: false; reason: 'unsigned' | 'bad_signature' | 'not_configured' };

/**
 * Razorpay's webhooks.
 *
 * Three properties matter here, and each is the answer to something that goes
 * wrong in production:
 *
 *   **Verified.** The signature is checked over the raw request bytes, before
 *   anything is parsed. An unsigned or mis-signed body never reaches the rest
 *   of the system.
 *
 *   **Idempotent.** The event is written to `webhook_events` keyed on the
 *   gateway's own event id *before* it is acted on. Razorpay guarantees
 *   at-least-once delivery, so the same event will arrive again; the second
 *   delivery finds the row and does nothing but increment a counter.
 *
 *   **Order-independent.** Events arrive out of order — `payment.authorized`
 *   can follow `payment.captured`. So no event is treated as a transition
 *   from a previous state. Each one causes the payment to be re-read from the
 *   gateway and the current truth recorded, which is the same answer whatever
 *   order they land in.
 */
@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly razorpay: RazorpayClient,
  ) {}

  async handleRazorpay(input: {
    rawBody: Buffer | undefined;
    signature: string | undefined;
    eventId: string | undefined;
  }): Promise<WebhookOutcome> {
    const secret = this.razorpay.webhookSecret;

    if (!secret) {
      this.logger.error('A Razorpay webhook arrived but RAZORPAY_WEBHOOK_SECRET is not set');
      return { accepted: false, reason: 'not_configured' };
    }

    if (!input.rawBody || !input.eventId) {
      return { accepted: false, reason: 'unsigned' };
    }

    if (!verifyWebhookSignature(input.rawBody, input.signature, secret)) {
      // Logged, never stored: an unverified body is not evidence of anything,
      // and keeping attacker-controlled payloads invites someone to read them
      // later as though they were real.
      this.logger.warn(`Rejected a webhook with event id ${input.eventId}: bad signature`);
      return { accepted: false, reason: 'bad_signature' };
    }

    const payload = this.parse(input.rawBody);
    const eventType = typeof payload.event === 'string' ? payload.event : 'unknown';

    // Written first. From here on a duplicate is a constraint violation
    // rather than a second refund.
    try {
      await this.prisma.webhookEvent.create({
        data: {
          eventId: input.eventId,
          eventType,
          payload: payload as Prisma.InputJsonValue,
          status: WebhookStatus.RECEIVED,
        },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        throw error;
      }

      // Seen before. Usually that means it was handled and this is the
      // gateway being thorough — but an event whose first attempt *failed*
      // is exactly the one the gateway is retrying for, and must be tried
      // again, not waved through as done.
      const retrying = await this.claimForRetry(input.eventId);

      if (!retrying) {
        await this.prisma.webhookEvent.update({
          where: { eventId: input.eventId },
          data: { deliveryCount: { increment: 1 } },
        });

        this.logger.log(`Webhook ${input.eventId} (${eventType}) delivered again; already handled`);
        return { accepted: true, status: WebhookStatus.PROCESSED, duplicate: true };
      }

      this.logger.log(`Webhook ${input.eventId} (${eventType}) is being tried again`);
    }

    if (!HANDLED.has(eventType)) {
      await this.finish(input.eventId, WebhookStatus.IGNORED);
      return { accepted: true, status: WebhookStatus.IGNORED, duplicate: false };
    }

    try {
      await this.apply(eventType, payload);
      await this.finish(input.eventId, WebhookStatus.PROCESSED);
      return { accepted: true, status: WebhookStatus.PROCESSED, duplicate: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      await this.prisma.webhookEvent.update({
        where: { eventId: input.eventId },
        data: { status: WebhookStatus.FAILED, error: message.slice(0, 1000) },
      });

      this.logger.error(`Webhook ${input.eventId} (${eventType}) failed: ${message}`);
      throw error;
    }
  }

  /**
   * Whether a repeated event should be processed again.
   *
   * Only one of several simultaneous deliveries can win this: the claim is a
   * conditional update, so the others find it already taken and are treated as
   * the duplicates they are.
   */
  private async claimForRetry(eventId: string): Promise<boolean> {
    const existing = await this.prisma.webhookEvent.findUnique({ where: { eventId } });
    if (!existing) return false;

    if (existing.status === WebhookStatus.FAILED) {
      const { count } = await this.prisma.webhookEvent.updateMany({
        where: { eventId, status: WebhookStatus.FAILED },
        data: { status: WebhookStatus.RECEIVED, error: null, deliveryCount: { increment: 1 } },
      });

      return count === 1;
    }

    // Stored but never finished: the process died between writing it and
    // acting on it. Given a minute to finish before it is picked up again.
    if (
      existing.status === WebhookStatus.RECEIVED &&
      Date.now() - existing.receivedAt.getTime() > STALE_AFTER_MS
    ) {
      const { count } = await this.prisma.webhookEvent.updateMany({
        where: { eventId, status: WebhookStatus.RECEIVED, deliveryCount: existing.deliveryCount },
        data: { deliveryCount: { increment: 1 } },
      });

      return count === 1;
    }

    return false;
  }

  /**
   * Acts on a verified event.
   *
   * Note what this does *not* do: read the amounts out of the event. The event
   * is a nudge; the gateway's API is the source. That is what keeps a
   * late-arriving event from overwriting a newer truth with an older one.
   */
  private async apply(eventType: string, payload: Record<string, unknown>): Promise<void> {
    const paymentId = extractPaymentId(payload);

    if (!paymentId) {
      this.logger.warn(`Webhook ${eventType} carried no payment id`);
      return;
    }

    const gatewayPayment = await this.razorpay.getPayment(paymentId);
    await this.payments.applyGatewayPayment(gatewayPayment, `webhook:${eventType}`);

    if (eventType.startsWith('refund.')) {
      await this.syncRefund(gatewayPayment);
    }
  }

  /**
   * Brings our refund rows into line after a refund event.
   *
   * The totals are recomputed from the rows rather than taken from the event,
   * so a duplicate or out-of-order refund event cannot double-count.
   */
  private async syncRefund(gateway: GatewayPayment): Promise<void> {
    const payment = await this.prisma.payment.findFirst({
      where: { providerPaymentId: gateway.id },
    });

    if (!payment) return;

    await this.prisma.$transaction((tx) =>
      this.payments.applyRefundTotals(tx, payment.id, payment.orderId),
    );
  }

  private async finish(eventId: string, status: WebhookStatus): Promise<void> {
    await this.prisma.webhookEvent.update({
      where: { eventId },
      data: { status, processedAt: new Date() },
    });
  }

  private parse(rawBody: Buffer): Record<string, unknown> {
    try {
      return JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
}

/** Digs the payment id out of Razorpay's nested event envelope. */
function extractPaymentId(payload: Record<string, unknown>): string | null {
  const container = payload.payload as
    | { payment?: { entity?: { id?: string } }; refund?: { entity?: { payment_id?: string } } }
    | undefined;

  return container?.payment?.entity?.id ?? container?.refund?.entity?.payment_id ?? null;
}

export { extractPaymentId, HANDLED };

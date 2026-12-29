import { createHmac } from 'node:crypto';

import { Prisma, WebhookStatus } from '@caelens/database';

import { WebhooksService, extractPaymentId } from './webhooks.service';
import type { PaymentsService } from './payments.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { RazorpayClient } from './razorpay.client';

/**
 * What happens when the gateway talks to us.
 *
 * The three properties under test are the three that cost money when they are
 * wrong: an unverified body must never be acted on, the same event arriving
 * twice must not act twice, and the order events arrive in must not matter.
 */

const WEBHOOK_SECRET = 'webhook-secret';

function body(event: string, paymentId = 'pay_abc123') {
  return JSON.stringify({
    event,
    payload: { payment: { entity: { id: paymentId } } },
  });
}

function sign(raw: string): string {
  return createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
}

function buildService({
  existingEvent = false,
  applyThrows = false,
  // A flag rather than `secret: undefined`: passing undefined to a parameter
  // with a default gets you the default, which quietly made this stub
  // configured when the test meant it not to be.
  noSecret = false,
  // What the stored copy of a repeated event says happened to it the first time.
  earlierStatus = WebhookStatus.PROCESSED,
  earlierReceivedAt = new Date(),
}: {
  existingEvent?: boolean;
  applyThrows?: boolean;
  noSecret?: boolean;
  earlierStatus?: WebhookStatus;
  earlierReceivedAt?: Date;
} = {}) {
  const created: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];

  const duplicate = new Prisma.PrismaClientKnownRequestError('duplicate', {
    code: 'P2002',
    clientVersion: 'test',
  });

  const prisma = {
    webhookEvent: {
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
        if (existingEvent) return Promise.reject(duplicate);
        created.push(data);
        return Promise.resolve(data);
      }),
      update: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return Promise.resolve(data);
      }),
      findUnique: jest.fn().mockResolvedValue({
        status: earlierStatus,
        receivedAt: earlierReceivedAt,
        deliveryCount: 1,
      }),
      // A conditional claim: the first caller wins, which is all a test needs.
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    payment: { findFirst: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn().mockImplementation((fn: (c: unknown) => unknown) => fn({})),
  } as unknown as PrismaService;

  const applyGatewayPayment = jest
    .fn()
    .mockImplementation(() =>
      applyThrows ? Promise.reject(new Error('database is down')) : Promise.resolve(),
    );

  const payments = {
    applyGatewayPayment,
    applyRefundTotals: jest.fn().mockResolvedValue(undefined),
  } as unknown as PaymentsService;

  const getPayment = jest.fn().mockResolvedValue({
    id: 'pay_abc123',
    order_id: 'order_abc123',
    status: 'captured',
    amount: 302900,
    currency: 'INR',
    method: 'upi',
    captured: true,
  });

  const razorpay = {
    webhookSecret: noSecret ? undefined : WEBHOOK_SECRET,
    getPayment,
  } as unknown as RazorpayClient;

  return {
    service: new WebhooksService(prisma, payments, razorpay),
    prisma,
    created,
    updates,
    applyGatewayPayment,
    getPayment,
  };
}

describe('WebhooksService', () => {
  describe('verification comes first', () => {
    it('acts on a correctly signed event', async () => {
      const raw = body('payment.captured');
      const { service, applyGatewayPayment } = buildService();

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_1',
      });

      expect(outcome).toEqual({
        accepted: true,
        status: WebhookStatus.PROCESSED,
        duplicate: false,
      });
      expect(applyGatewayPayment).toHaveBeenCalledTimes(1);
    });

    it('refuses a bad signature and stores nothing', async () => {
      const raw = body('payment.captured');
      const { service, created, applyGatewayPayment } = buildService();

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: 'f'.repeat(64),
        eventId: 'evt_2',
      });

      expect(outcome).toEqual({ accepted: false, reason: 'bad_signature' });
      // An unverified payload is not evidence of anything, and keeping it
      // invites someone to read it later as though it were real.
      expect(created).toHaveLength(0);
      expect(applyGatewayPayment).not.toHaveBeenCalled();
    });

    it('refuses when no webhook secret is configured', async () => {
      const raw = body('payment.captured');
      const { service, applyGatewayPayment } = buildService({ noSecret: true });

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_3',
      });

      // Fails closed. An unconfigured deployment must not accept everything.
      expect(outcome).toEqual({ accepted: false, reason: 'not_configured' });
      expect(applyGatewayPayment).not.toHaveBeenCalled();
    });

    it('refuses a request with no event id', async () => {
      const raw = body('payment.captured');
      const { service } = buildService();

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: undefined,
      });

      // Without the id there is nothing to deduplicate on, so acting would
      // risk acting twice.
      expect(outcome).toEqual({ accepted: false, reason: 'unsigned' });
    });
  });

  describe('the same event, again', () => {
    it('does nothing the second time', async () => {
      const raw = body('payment.captured');
      const { service, applyGatewayPayment, updates } = buildService({ existingEvent: true });

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_1',
      });

      expect(outcome).toEqual({ accepted: true, status: WebhookStatus.PROCESSED, duplicate: true });
      // The crucial assertion: a redelivered capture must not be applied a
      // second time.
      expect(applyGatewayPayment).not.toHaveBeenCalled();
      expect(updates[0]).toEqual({ deliveryCount: { increment: 1 } });
    });

    it('still answers 2XX, so the gateway stops retrying', async () => {
      const raw = body('payment.captured');
      const { service } = buildService({ existingEvent: true });

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_1',
      });

      expect(outcome.accepted).toBe(true);
    });
  });

  describe('an event whose first attempt failed', () => {
    it('is tried again when the gateway retries, instead of being waved through', async () => {
      // The gateway retries precisely because it was told we failed. Treating
      // the retry as a duplicate would leave a paid order unpaid for ever.
      const raw = body('payment.captured');
      const { service, applyGatewayPayment } = buildService({
        existingEvent: true,
        earlierStatus: WebhookStatus.FAILED,
      });

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_retry',
      });

      expect(applyGatewayPayment).toHaveBeenCalledTimes(1);
      expect(outcome).toEqual({
        accepted: true,
        status: WebhookStatus.PROCESSED,
        duplicate: false,
      });
    });

    it('is not tried twice when two retries arrive together', async () => {
      const raw = body('payment.captured');
      const { service, applyGatewayPayment, prisma } = buildService({
        existingEvent: true,
        earlierStatus: WebhookStatus.FAILED,
      });

      // Somebody else got there first: the conditional claim matches nothing.
      (prisma.webhookEvent.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_retry',
      });

      expect(applyGatewayPayment).not.toHaveBeenCalled();
      expect(outcome).toMatchObject({ accepted: true, duplicate: true });
    });

    it('picks up an event that was stored but never finished, once it is clearly stuck', async () => {
      const raw = body('payment.captured');
      const { service, applyGatewayPayment } = buildService({
        existingEvent: true,
        earlierStatus: WebhookStatus.RECEIVED,
        earlierReceivedAt: new Date(Date.now() - 5 * 60_000),
      });

      await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_stuck',
      });

      expect(applyGatewayPayment).toHaveBeenCalledTimes(1);
    });

    it('leaves one that is only just stored alone, since it may still be running', async () => {
      const raw = body('payment.captured');
      const { service, applyGatewayPayment } = buildService({
        existingEvent: true,
        earlierStatus: WebhookStatus.RECEIVED,
      });

      await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_busy',
      });

      expect(applyGatewayPayment).not.toHaveBeenCalled();
    });
  });

  describe('events we do not handle', () => {
    it('records them and does nothing', async () => {
      const raw = body('subscription.charged');
      const { service, applyGatewayPayment, created } = buildService();

      const outcome = await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_4',
      });

      expect(outcome).toEqual({ accepted: true, status: WebhookStatus.IGNORED, duplicate: false });
      expect(applyGatewayPayment).not.toHaveBeenCalled();
      // Still stored: a surprising event is worth being able to look at.
      expect(created).toHaveLength(1);
    });
  });

  describe('the gateway is the source, not the event', () => {
    it('re-reads the payment rather than trusting the body', async () => {
      // The event body here claims a tiny amount. If the handler believed it,
      // an order would be settled for ₹1 — so it must go and ask instead.
      const raw = JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'pay_abc123', amount: 100, captured: true } } },
      });

      const { service, getPayment, applyGatewayPayment } = buildService();

      await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_5',
      });

      expect(getPayment).toHaveBeenCalledWith('pay_abc123');
      expect(applyGatewayPayment).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 302900 }),
        'webhook:payment.captured',
      );
    });

    it('treats a late authorised event the same as any other', async () => {
      // Razorpay does not guarantee order: authorized can arrive after
      // captured. Because each event re-reads the truth, the late one cannot
      // walk the payment backwards.
      const raw = body('payment.authorized');
      const { service, applyGatewayPayment } = buildService();

      await service.handleRazorpay({
        rawBody: Buffer.from(raw),
        signature: sign(raw),
        eventId: 'evt_6',
      });

      expect(applyGatewayPayment).toHaveBeenCalledWith(
        expect.objectContaining({ captured: true, status: 'captured' }),
        'webhook:payment.authorized',
      );
    });
  });

  describe('when processing fails', () => {
    it('records the failure and rethrows, so the gateway retries', async () => {
      const raw = body('payment.captured');
      const { service, updates } = buildService({ applyThrows: true });

      await expect(
        service.handleRazorpay({
          rawBody: Buffer.from(raw),
          signature: sign(raw),
          eventId: 'evt_7',
        }),
      ).rejects.toThrow('database is down');

      expect(updates.at(-1)).toMatchObject({
        status: WebhookStatus.FAILED,
        error: expect.stringContaining('database is down') as unknown,
      });
    });
  });

  describe('finding the payment in the envelope', () => {
    it('reads a payment event', () => {
      expect(extractPaymentId({ payload: { payment: { entity: { id: 'pay_1' } } } })).toBe('pay_1');
    });

    it('reads a refund event, which nests it differently', () => {
      expect(extractPaymentId({ payload: { refund: { entity: { payment_id: 'pay_2' } } } })).toBe(
        'pay_2',
      );
    });

    it('answers null for an envelope it does not recognise', () => {
      expect(extractPaymentId({})).toBeNull();
      expect(extractPaymentId({ payload: {} })).toBeNull();
    });
  });
});

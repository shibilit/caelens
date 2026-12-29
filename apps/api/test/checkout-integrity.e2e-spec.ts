import { INestApplication, ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { OrderStatus, PaymentStatus, ReservationStatus } from '@caelens/database';
import cookieParser from 'cookie-parser';
import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PaymentsService } from '../src/payments/payments.service';
import { RazorpayClient, type GatewayPayment } from '../src/payments/razorpay.client';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * The four ways a shop loses money at checkout, each tried against a real
 * database and a stand-in for Razorpay:
 *
 *   1. price tampering  — a browser that tells the server what things cost
 *   2. overselling      — two people buying the last piece
 *   3. a payment gap    — money taken, order never marked paid
 *   4. a double charge  — one order paid for twice
 *
 * The stand-in gateway is on this machine, so nothing here touches Razorpay or
 * a card. It is deliberately a little slow to create orders, which is what
 * makes two simultaneous requests actually overlap instead of running one
 * after the other by luck.
 */

const RUN = randomUUID().slice(0, 8);
const UNIT_PRICE = 250000; // ₹2,500
const WEBHOOK_SECRET = 'test-webhook-secret';

interface OrderBody {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  totals: { subtotalPaise: number; totalPaise: number };
  events: Array<{ message: string }>;
}

interface SessionBody {
  gatewayOrderId: string;
  amountPaise: number;
}

const bodyOf = <T>(response: { body: unknown }) => response.body as T;

/** Razorpay, on this machine. */
class FakeGateway {
  readonly isConfigured = true;
  readonly publishableKeyId = 'rzp_test_standin';
  readonly checkoutSecret = 'test-checkout-secret';
  readonly webhookSecret = WEBHOOK_SECRET;

  createCalls = 0;
  captureCalls = 0;
  failGetPaymentTimes = 0;
  readonly orders = new Map<string, { amount: number; currency: string }>();
  readonly payments = new Map<string, GatewayPayment>();
  readonly refunds: Array<{ paymentId: string; amountPaise: number; refundId: string }> = [];
  private counter = 0;

  async createOrder(input: { amountPaise: number; currency: string }) {
    this.createCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 60));
    const id = `order_${RUN}_${++this.counter}`;
    this.orders.set(id, { amount: input.amountPaise, currency: input.currency });
    return { id, amount: input.amountPaise, currency: input.currency, status: 'created' };
  }

  getPayment(id: string): Promise<GatewayPayment> {
    if (this.failGetPaymentTimes > 0) {
      this.failGetPaymentTimes -= 1;
      return Promise.reject(
        new ServiceUnavailableException('Could not reach the payment provider.'),
      );
    }

    const payment = this.payments.get(id);
    return payment ? Promise.resolve({ ...payment }) : Promise.reject(new Error('no such payment'));
  }

  getOrderPayments(orderId: string): Promise<GatewayPayment[]> {
    return Promise.resolve(
      [...this.payments.values()].filter((payment) => payment.order_id === orderId),
    );
  }

  capture(id: string): Promise<GatewayPayment> {
    this.captureCalls += 1;
    const payment = this.payments.get(id)!;
    payment.status = 'captured';
    payment.captured = true;
    return Promise.resolve({ ...payment });
  }

  refund(input: { paymentId: string; amountPaise: number; refundId: string }) {
    this.refunds.push(input);
    return Promise.resolve({
      id: `rfnd_${RUN}_${this.refunds.length}`,
      amount: input.amountPaise,
      status: 'processed' as const,
      payment_id: input.paymentId,
    });
  }

  /** A customer paying on a gateway order. Returns the payment id. */
  pay(
    gatewayOrderId: string,
    options: { amount?: number; status?: GatewayPayment['status'] } = {},
  ): string {
    const order = this.orders.get(gatewayOrderId)!;
    const status = options.status ?? 'captured';
    const id = `pay_${RUN}${++this.counter}`;

    this.payments.set(id, {
      id,
      order_id: gatewayOrderId,
      status,
      amount: options.amount ?? order.amount,
      currency: order.currency,
      method: 'upi',
      captured: status === 'captured',
    });

    return id;
  }
}

describe('Checkout integrity (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let payments: PaymentsService;
  const gateway = new FakeGateway();

  const created = {
    categoryId: '',
    colorId: '',
    productId: '',
    zoneId: null as string | null,
  };
  let variantCount = 0;
  /** A real account to attribute staff actions to, so the audit trail can record them. */
  let staffId = '';

  const email = (name: string) => `${name}-${RUN}@example.test`;
  const key = () => `test-${randomUUID()}`;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      // Several dozen orders a minute from one address is what these tests do
      // on purpose; the rate limit has its own tests.
      .overrideProvider(ThrottlerStorage)
      .useValue({
        increment: () =>
          Promise.resolve({
            totalHits: 1,
            timeToExpire: 0,
            isBlocked: false,
            timeToBlockExpire: 0,
          }),
      })
      .overrideProvider(RazorpayClient)
      .useValue(gateway)
      .compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);
    payments = app.get(PaymentsService);

    const category = await prisma.category.create({
      data: { name: `Integrity ${RUN}`, slug: `integrity-${RUN}` },
    });
    const color = await prisma.color.create({
      data: { name: `Itg ${RUN}`, slug: `itg-${RUN}`, hexCode: '#123456' },
    });
    const product = await prisma.product.create({
      data: {
        name: `Integrity Shirt ${RUN}`,
        slug: `integrity-shirt-${RUN}`,
        description: 'Fixture.',
        status: 'PUBLISHED',
        publishedAt: new Date(),
        categoryId: category.id,
        basePrice: UNIT_PRICE,
      },
    });

    staffId = (
      await prisma.user.create({
        data: { email: email('staff'), passwordHash: 'not-a-real-hash', role: 'STAFF' },
      })
    ).id;

    created.categoryId = category.id;
    created.colorId = color.id;
    created.productId = product.id;

    const existingDefault = await prisma.shippingZone.findFirst({ where: { isDefault: true } });
    if (!existingDefault) {
      const zone = await prisma.shippingZone.create({
        data: { name: `Integrity ${RUN}`, isDefault: true, feePaise: 4900 },
      });
      created.zoneId = zone.id;
    }
  });

  afterAll(async () => {
    await prisma.webhookEvent.deleteMany({ where: { eventId: { startsWith: `evt_${RUN}` } } });
    await prisma.order.deleteMany({
      where: { contactEmail: { endsWith: `-${RUN}@example.test` } },
    });
    await prisma.productVariant.deleteMany({ where: { productId: created.productId } });
    await prisma.product.deleteMany({ where: { id: created.productId } });
    await prisma.color.deleteMany({ where: { id: created.colorId } });
    await prisma.category.deleteMany({ where: { id: created.categoryId } });
    if (created.zoneId) await prisma.shippingZone.delete({ where: { id: created.zoneId } });
    await prisma.auditLog.deleteMany({ where: { actorId: staffId } });
    await prisma.user.deleteMany({ where: { id: staffId } });
    await app.close();
  });

  // -------------------------------------------------------------------------

  /** A fresh variant, so no test's stock is another test's business. */
  async function variant(stockQuantity: number): Promise<string> {
    variantCount += 1;
    const row = await prisma.productVariant.create({
      data: {
        productId: created.productId,
        sku: `ITG-${RUN}-${variantCount}`.toUpperCase(),
        size: `T${variantCount}`,
        colorId: created.colorId,
        stockQuantity,
      },
    });
    return row.id;
  }

  const ADDRESS = {
    fullName: 'Test Shopper',
    phone: '9876543210',
    line1: '12 Residency Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560025',
  };

  function place(
    variantId: string,
    options: {
      who?: string;
      quantity?: number;
      method?: 'COD' | 'PREPAID';
      idempotencyKey?: string;
      displayed?: number;
      extra?: object;
    } = {},
  ) {
    return request(app.getHttpServer())
      .post('/api/v1/orders')
      .send({
        items: [
          {
            variantId,
            quantity: options.quantity ?? 1,
            ...(options.displayed !== undefined
              ? { displayedUnitPricePaise: options.displayed }
              : {}),
          },
        ],
        paymentMethod: options.method ?? 'PREPAID',
        address: ADDRESS,
        contactEmail: email(options.who ?? `buyer-${randomUUID().slice(0, 6)}`),
        contactPhone: '9876543210',
        idempotencyKey: options.idempotencyKey ?? key(),
        ...options.extra,
      });
  }

  async function placed(
    variantId: string,
    options: Parameters<typeof place>[1] = {},
  ): Promise<{ order: OrderBody; email: string }> {
    const who = options.who ?? `buyer-${randomUUID().slice(0, 6)}`;
    const response = await place(variantId, { ...options, who }).expect(201);
    return { order: bodyOf<OrderBody>(response), email: email(who) };
  }

  function startPayment(orderNumber: string, contactEmail: string) {
    return request(app.getHttpServer())
      .post('/api/v1/payments/checkout-session')
      .send({ orderNumber, contactEmail });
  }

  function verifyPayment(orderNumber: string, contactEmail: string) {
    return request(app.getHttpServer())
      .post('/api/v1/payments/verify')
      .send({ orderNumber, contactEmail });
  }

  function webhook(event: string, paymentId: string, eventId = `evt_${RUN}_${randomUUID()}`) {
    const raw = JSON.stringify({ event, payload: { payment: { entity: { id: paymentId } } } });
    const signature = createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');

    return request(app.getHttpServer())
      .post('/api/v1/webhooks/razorpay')
      .set('content-type', 'application/json')
      .set('x-razorpay-signature', signature)
      .set('x-razorpay-event-id', eventId)
      .send(raw);
  }

  /** An order placed, a gateway order opened for it, and the id of that gateway order. */
  async function readyToPay(stock = 5) {
    const variantId = await variant(stock);
    const { order, email: contactEmail } = await placed(variantId);
    const session = bodyOf<SessionBody>(
      await startPayment(order.orderNumber, contactEmail).expect(201),
    );

    return { variantId, order, contactEmail, gatewayOrderId: session.gatewayOrderId };
  }

  const orderRow = (id: string) =>
    prisma.order.findUniqueOrThrow({
      where: { id },
      include: { reservations: true, payments: true, refunds: true, events: true },
    });

  // =========================================================================
  // 1. Price tampering
  // =========================================================================

  describe('1. price tampering: the server works out every price itself', () => {
    it('charges the catalogue price, whatever the browser says it costs', async () => {
      const variantId = await variant(5);

      // Right price displayed: the order is made, at the catalogue's figure.
      const { order } = await placed(variantId, { quantity: 2, displayed: UNIT_PRICE });
      expect(order.totals.subtotalPaise).toBe(2 * UNIT_PRICE);

      // Wrong (much cheaper) price displayed: the order is refused, not placed
      // at that price, and the shopper is told the price moved.
      const response = await place(variantId, { displayed: 1 }).expect(409);
      const kinds = (response.body as { adjustments: Array<{ kind: string }> }).adjustments.map(
        (adjustment) => adjustment.kind,
      );
      expect(kinds).toContain('PRICE_CHANGED');

      const made = await prisma.order.count({
        where: {
          items: { some: { variantId } },
          contactEmail: { endsWith: `-${RUN}@example.test` },
        },
      });
      expect(made).toBe(1);
    });

    it.each([
      ['a unit price', { unitPricePaise: 1 }],
      ['a total', { totalPaise: 1 }],
      ['a subtotal', { subtotalPaise: 1 }],
      ['a discount', { discountPaise: 999999 }],
      ['a shipping fee', { shippingPaise: 0 }],
    ])('refuses a request that tries to state %s', async (_name, field) => {
      const variantId = await variant(5);

      // The same request without the extra field is accepted, so the 400 is
      // about the field and nothing else.
      await place(variantId).expect(201);
      await place(variantId, { extra: field }).expect(400);
    });

    it('also refuses a price smuggled into a line', async () => {
      const variantId = await variant(5);

      await request(app.getHttpServer())
        .post('/api/v1/orders')
        .send({
          items: [{ variantId, quantity: 1, unitPricePaise: 1 }],
          paymentMethod: 'PREPAID',
          address: ADDRESS,
          contactEmail: email('smuggle'),
          contactPhone: '9876543210',
          idempotencyKey: key(),
        })
        .expect(400);
    });

    it('is backed by the database: an order whose subtotal is not its lines cannot be stored', async () => {
      const variantId = await variant(5);

      await expect(
        prisma.order.create({
          data: {
            orderNumber: `CL-TEST-${RUN}-A`.slice(0, 24),
            paymentMethod: 'COD',
            contactEmail: email('forged'),
            contactPhone: '9876543210',
            subtotalPaise: 100,
            totalPaise: 100,
            shipFullName: 'X',
            shipPhone: '9876543210',
            shipLine1: 'X',
            shipCity: 'X',
            shipState: 'X',
            shipPostalCode: '560025',
            items: {
              create: [
                {
                  variantId,
                  productName: 'Forged',
                  productSlug: 'forged',
                  sku: 'FORGED',
                  size: 'M',
                  colorName: 'Black',
                  colorHex: '#000000',
                  unitPricePaise: UNIT_PRICE,
                  quantity: 1,
                  lineTotalPaise: UNIT_PRICE,
                },
              ],
            },
          },
        }),
      ).rejects.toThrow();
    });

    it('is backed by the database: a payment for the wrong amount cannot be stored', async () => {
      const { order } = await readyToPay();

      await expect(
        prisma.payment.create({
          data: { orderId: order.id, amountPaise: 100, currency: 'INR', status: 'FAILED' },
        }),
      ).rejects.toThrow();
    });

    it('does not settle an order from a payment for the wrong amount', async () => {
      const { order, gatewayOrderId } = await readyToPay();

      // Somebody pays ₹1 against a ₹2,500 order. The gateway reports it truthfully.
      const paymentId = gateway.pay(gatewayOrderId, { amount: 100 });
      await webhook('payment.captured', paymentId).expect(200);

      const row = await orderRow(order.id);
      expect(row.paymentStatus).toBe(PaymentStatus.PENDING);
      expect(row.status).toBe(OrderStatus.PENDING);
      // Left for a person, with a note only staff can see.
      expect(row.events.some((event) => event.message.includes('has not been applied'))).toBe(true);
    });
  });

  // =========================================================================
  // 2. Overselling
  // =========================================================================

  describe('2. overselling: the last piece can only be sold once', () => {
    it('lets exactly one of many simultaneous buyers have the last piece', async () => {
      const variantId = await variant(1);

      const results = await Promise.all(
        Array.from({ length: 10 }, (_, index) =>
          place(variantId, { who: `race-${index}`, method: index % 2 ? 'COD' : 'PREPAID' }),
        ),
      );

      const won = results.filter((response) => response.status === 201);
      const lost = results.filter((response) => response.status !== 201);

      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(9);
      // Refused politely, never an error the shopper would see as a crash.
      for (const response of lost) expect([400, 409]).toContain(response.status);

      const held = await prisma.inventoryReservation.aggregate({
        where: { variantId, status: ReservationStatus.HELD },
        _sum: { quantity: true },
      });
      expect(held._sum.quantity).toBe(1);
    });

    it('holds an unpaid online order for ten minutes, not longer', async () => {
      const variantId = await variant(3);
      const before = Date.now();
      const { order } = await placed(variantId);

      const [hold] = (await orderRow(order.id)).reservations;
      const minutes = (hold!.expiresAt!.getTime() - before) / 60_000;

      expect(minutes).toBeGreaterThan(9.5);
      expect(minutes).toBeLessThan(10.5);
    });

    it('gives a lapsed hold to the next buyer', async () => {
      const variantId = await variant(1);
      const { order: first } = await placed(variantId);

      await prisma.inventoryReservation.updateMany({
        where: { orderId: first.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });

      // The abandoned checkout no longer keeps the piece from being sold.
      await placed(variantId, { method: 'COD' });
    });

    it('takes the stock back when a payment arrives late and the piece is still there', async () => {
      const { order, variantId, gatewayOrderId } = await readyToPay(5);

      await prisma.inventoryReservation.updateMany({
        where: { orderId: order.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      // Someone else's order is placed, which is what lets the lapsed hold go.
      await placed(variantId, { method: 'COD' });

      await webhook('payment.captured', gateway.pay(gatewayOrderId)).expect(200);

      const row = await orderRow(order.id);
      expect(row.status).toBe(OrderStatus.CONFIRMED);
      expect(row.paymentStatus).toBe(PaymentStatus.PAID);
      // Held for good now, not on a timer.
      expect(row.reservations[0]).toMatchObject({
        status: ReservationStatus.HELD,
        expiresAt: null,
      });
    });

    it('cancels and refunds when a payment arrives late and the piece has sold', async () => {
      const { order, variantId, gatewayOrderId } = await readyToPay(1);

      await prisma.inventoryReservation.updateMany({
        where: { orderId: order.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const { order: second } = await placed(variantId, { method: 'COD' });

      const paymentId = gateway.pay(gatewayOrderId);
      const refundsBefore = gateway.refunds.length;
      await webhook('payment.captured', paymentId).expect(200);

      const row = await orderRow(order.id);
      expect(row.status).toBe(OrderStatus.CANCELLED);
      expect(row.paymentStatus).toBe(PaymentStatus.REFUNDED);
      expect(gateway.refunds).toHaveLength(refundsBefore + 1);
      expect(gateway.refunds.at(-1)).toMatchObject({
        paymentId,
        amountPaise: row.totalPaise,
      });

      // The shopper who bought it keeps it: still exactly one hold on the piece.
      const winner = await orderRow(second.id);
      expect(winner.reservations[0]!.status).toBe(ReservationStatus.HELD);
      const held = await prisma.inventoryReservation.aggregate({
        where: { variantId, status: ReservationStatus.HELD },
        _sum: { quantity: true },
      });
      expect(held._sum.quantity).toBe(1);

      // Told again about the same payment, it is not refunded again.
      await webhook('payment.captured', paymentId).expect(200);
      expect(gateway.refunds).toHaveLength(refundsBefore + 1);
    });

    it('renews the hold when payment is started, and refuses to start if the piece has sold', async () => {
      const variantId = await variant(1);
      const { order, email: contactEmail } = await placed(variantId);

      // Nearly out of time: starting payment buys another ten minutes.
      await prisma.inventoryReservation.updateMany({
        where: { orderId: order.id },
        data: { expiresAt: new Date(Date.now() + 60_000) },
      });
      await startPayment(order.orderNumber, contactEmail).expect(201);

      const [hold] = (await orderRow(order.id)).reservations;
      expect(hold!.expiresAt!.getTime() - Date.now()).toBeGreaterThan(9 * 60_000);

      // A different order: lapsed, then sold to somebody else, then asked to pay.
      const second = await variant(1);
      const { order: late, email: lateEmail } = await placed(second);
      await prisma.inventoryReservation.updateMany({
        where: { orderId: late.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      await placed(second, { method: 'COD' });

      const created = gateway.createCalls;
      await startPayment(late.orderNumber, lateEmail).expect(400);
      // Refused before any money was asked for, and the order let go.
      expect(gateway.createCalls).toBe(created);
      expect((await orderRow(late.id)).status).toBe(OrderStatus.CANCELLED);
    });

    it('does not let an order be kept for ever by starting payment again and again', async () => {
      const variantId = await variant(2);
      const { order, email: contactEmail } = await placed(variantId);

      await prisma.order.update({
        where: { id: order.id },
        data: { placedAt: new Date(Date.now() - 31 * 60_000) },
      });

      await startPayment(order.orderNumber, contactEmail).expect(400);
      expect((await orderRow(order.id)).status).toBe(OrderStatus.CANCELLED);
    });
  });

  // =========================================================================
  // 3. The payment gap
  // =========================================================================

  describe('3. a paid order is always found, whichever message gets lost', () => {
    it('settles from the webhook alone, with the browser never reporting back', async () => {
      const { order, gatewayOrderId } = await readyToPay();

      await webhook('payment.captured', gateway.pay(gatewayOrderId)).expect(200);

      const row = await orderRow(order.id);
      expect(row.paymentStatus).toBe(PaymentStatus.PAID);
      expect(row.status).toBe(OrderStatus.CONFIRMED);
    });

    it('rejects a webhook that was not signed by the gateway', async () => {
      const { order, gatewayOrderId } = await readyToPay();
      const paymentId = gateway.pay(gatewayOrderId);
      const raw = JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: paymentId } } },
      });

      await request(app.getHttpServer())
        .post('/api/v1/webhooks/razorpay')
        .set('content-type', 'application/json')
        .set('x-razorpay-signature', 'f'.repeat(64))
        .set('x-razorpay-event-id', `evt_${RUN}_${randomUUID()}`)
        .send(raw)
        .expect(401);

      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PENDING);
    });

    it('settles when the gateway retries a webhook that failed the first time', async () => {
      const { order, gatewayOrderId } = await readyToPay();
      const paymentId = gateway.pay(gatewayOrderId);
      const eventId = `evt_${RUN}_${randomUUID()}`;

      // The gateway cannot be reached while handling the first delivery.
      gateway.failGetPaymentTimes = 1;
      await webhook('payment.captured', paymentId, eventId).expect(503);
      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PENDING);

      // The retry, same event id. It must be tried, not waved through as done.
      await webhook('payment.captured', paymentId, eventId).expect(200);
      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PAID);

      // And a third delivery is the harmless duplicate it now is.
      await webhook('payment.captured', paymentId, eventId).expect(200);
    });

    it('does not let a late "failed" message undo a payment that went through', async () => {
      const { order, gatewayOrderId } = await readyToPay();

      const failedFirst = gateway.pay(gatewayOrderId, { status: 'failed' });
      const succeeded = gateway.pay(gatewayOrderId);
      await webhook('payment.captured', succeeded).expect(200);
      // The earlier attempt's failure arrives afterwards.
      await webhook('payment.failed', failedFirst).expect(200);

      const row = await orderRow(order.id);
      expect(row.paymentStatus).toBe(PaymentStatus.PAID);
      expect(row.payments[0]).toMatchObject({ providerPaymentId: succeeded, status: 'CAPTURED' });
    });

    it('lets the customer press "check my payment" when nothing else got through', async () => {
      const { order, contactEmail, gatewayOrderId } = await readyToPay();

      // Paid at the bank. No callback, no webhook.
      gateway.pay(gatewayOrderId);

      const response = await verifyPayment(order.orderNumber, contactEmail).expect(200);
      expect(response.body).toMatchObject({ status: 'PAID', orderStatus: 'CONFIRMED' });

      // Pressing it again changes nothing.
      await verifyPayment(order.orderNumber, contactEmail).expect(200);
      expect(
        (await orderRow(order.id)).events.filter((e) => e.message.includes('Payment received')),
      ).toHaveLength(1);
    });

    it('says "not paid" when the gateway has nothing for the order', async () => {
      const { order, contactEmail } = await readyToPay();

      const response = await verifyPayment(order.orderNumber, contactEmail).expect(200);
      expect(response.body).toMatchObject({ status: 'PENDING' });
    });

    it('collects a payment the bank authorised but nobody captured', async () => {
      const { order, contactEmail, gatewayOrderId } = await readyToPay();
      const before = gateway.captureCalls;

      gateway.pay(gatewayOrderId, { status: 'authorized' });
      await verifyPayment(order.orderNumber, contactEmail).expect(200);

      expect(gateway.captureCalls).toBe(before + 1);
      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PAID);
    });

    it('only answers to someone who can show the order is theirs', async () => {
      const { order, gatewayOrderId } = await readyToPay();
      gateway.pay(gatewayOrderId);

      await verifyPayment(order.orderNumber, email('someone-else')).expect(404);
      await request(app.getHttpServer())
        .post('/api/v1/payments/verify')
        .send({ orderNumber: order.orderNumber })
        .expect(404);

      // Nothing was applied for the stranger.
      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PENDING);
    });

    it('rejects a callback with a forged signature', async () => {
      const { order, gatewayOrderId } = await readyToPay();
      const paymentId = gateway.pay(gatewayOrderId);

      await request(app.getHttpServer())
        .post('/api/v1/payments/confirm')
        .send({
          orderNumber: order.orderNumber,
          razorpayPaymentId: paymentId,
          razorpaySignature: 'a'.repeat(64),
        })
        .expect(400);

      expect((await orderRow(order.id)).paymentStatus).toBe(PaymentStatus.PENDING);
    });
  });

  // =========================================================================
  // 4. The double charge
  // =========================================================================

  describe('4. a double charge: one order is paid for once', () => {
    it('places one order however many times the same checkout is submitted at once', async () => {
      const variantId = await variant(3);
      const idempotencyKey = key();

      const results = await Promise.all(
        Array.from({ length: 6 }, () => place(variantId, { who: 'same', idempotencyKey })),
      );

      expect(results.map((response) => response.status)).toEqual(Array(6).fill(201));
      expect(new Set(results.map((response) => bodyOf<OrderBody>(response).id)).size).toBe(1);

      const orders = await prisma.order.count({ where: { idempotencyKey } });
      expect(orders).toBe(1);

      // The stock is held once, not six times.
      const held = await prisma.inventoryReservation.aggregate({
        where: { variantId, status: ReservationStatus.HELD },
        _sum: { quantity: true },
      });
      expect(held._sum.quantity).toBe(1);
    });

    it('answers a later retry with the first order, and refuses a request with no key', async () => {
      const variantId = await variant(3);
      const idempotencyKey = key();

      const first = bodyOf<OrderBody>(
        await place(variantId, { who: 'retry', idempotencyKey }).expect(201),
      );
      const again = bodyOf<OrderBody>(
        await place(variantId, { who: 'retry', idempotencyKey }).expect(201),
      );
      expect(again.id).toBe(first.id);

      await request(app.getHttpServer())
        .post('/api/v1/orders')
        .send({
          items: [{ variantId, quantity: 1 }],
          paymentMethod: 'PREPAID',
          address: ADDRESS,
          contactEmail: email('nokey'),
          contactPhone: '9876543210',
        })
        .expect(400);
    });

    it('opens one gateway order however many times Pay is pressed at once', async () => {
      const variantId = await variant(3);
      const { order, email: contactEmail } = await placed(variantId);
      const before = gateway.createCalls;

      const results = await Promise.all(
        Array.from({ length: 6 }, () => startPayment(order.orderNumber, contactEmail)),
      );

      // Each either got the one gateway order, or was asked to wait a moment.
      for (const response of results) expect([201, 409]).toContain(response.status);
      expect(results.some((response) => response.status === 201)).toBe(true);
      expect(gateway.createCalls - before).toBe(1);

      const ids = new Set(
        results
          .filter((response) => response.status === 201)
          .map((response) => bodyOf<SessionBody>(response).gatewayOrderId),
      );
      expect(ids.size).toBe(1);
      expect((await orderRow(order.id)).payments).toHaveLength(1);

      // Pressed again once it is open, the same one comes back.
      const later = bodyOf<SessionBody>(
        await startPayment(order.orderNumber, contactEmail).expect(201),
      );
      expect(ids.has(later.gatewayOrderId)).toBe(true);
      expect(gateway.createCalls - before).toBe(1);
    });

    it('refuses a second open payment at the database, if the application ever let one through', async () => {
      const { order } = await readyToPay();

      await expect(
        prisma.payment.create({
          data: {
            orderId: order.id,
            amountPaise: order.totals.totalPaise,
            currency: 'INR',
            status: 'CREATED',
            providerOrderId: `order_${RUN}_dup`,
          },
        }),
      ).rejects.toThrow();
    });

    it('does not open a new payment while one is authorised and waiting', async () => {
      const { order, contactEmail, gatewayOrderId } = await readyToPay();
      const before = gateway.createCalls;

      // The bank has approved it but the gateway cannot be reached to collect it.
      const paymentId = gateway.pay(gatewayOrderId, { status: 'authorized' });
      gateway.failGetPaymentTimes = 0;
      await webhook('payment.authorized', paymentId).expect(200);

      // Whether it was collected or not, a second payment must not be opened.
      const response = await startPayment(order.orderNumber, contactEmail);
      expect([400, 409]).toContain(response.status);
      expect(gateway.createCalls).toBe(before);
    });

    it('refunds a second payment for an order that is already paid', async () => {
      const { order, gatewayOrderId } = await readyToPay();

      const first = gateway.pay(gatewayOrderId);
      await webhook('payment.captured', first).expect(200);

      // The customer, impatient, paid again on another gateway order.
      const secondGatewayOrder = await gateway.createOrder({
        amountPaise: order.totals.totalPaise,
        currency: 'INR',
      });
      await prisma.payment.create({
        data: {
          orderId: order.id,
          amountPaise: order.totals.totalPaise,
          currency: 'INR',
          status: 'CREATED',
          providerOrderId: secondGatewayOrder.id,
        },
      });
      const second = gateway.pay(secondGatewayOrder.id);
      const refundsBefore = gateway.refunds.length;

      await webhook('payment.captured', second).expect(200);

      // The second payment goes back; the order is still paid by the first.
      expect(gateway.refunds).toHaveLength(refundsBefore + 1);
      expect(gateway.refunds.at(-1)).toMatchObject({
        paymentId: second,
        amountPaise: order.totals.totalPaise,
      });

      const row = await orderRow(order.id);
      expect(row.paymentStatus).toBe(PaymentStatus.PAID);
      expect(row.status).toBe(OrderStatus.CONFIRMED);
      expect(row.paidPaise).toBe(order.totals.totalPaise);

      // Told about it again, from every direction, it is still refunded once.
      await webhook('payment.captured', second).expect(200);
      await verifyPayment(order.orderNumber, row.contactEmail).expect(200);
      expect(gateway.refunds).toHaveLength(refundsBefore + 1);
    });

    it('refunds a payment that arrives after the customer cancelled', async () => {
      const { order, contactEmail, gatewayOrderId } = await readyToPay();

      // Cancelled straight through the database: what matters here is how the
      // payment is treated afterwards, not who pressed Cancel.
      await prisma.$transaction(async (tx) => {
        await tx.inventoryReservation.updateMany({
          where: { orderId: order.id },
          data: { status: ReservationStatus.RELEASED },
        });
        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.CANCELLED, cancelledAt: new Date() },
        });
      });

      const paymentId = gateway.pay(gatewayOrderId);
      const refundsBefore = gateway.refunds.length;
      await verifyPayment(order.orderNumber, contactEmail).expect(200);

      expect(gateway.refunds).toHaveLength(refundsBefore + 1);
      expect(gateway.refunds.at(-1)?.paymentId).toBe(paymentId);

      const row = await orderRow(order.id);
      expect(row.status).toBe(OrderStatus.CANCELLED);
      expect(row.paymentStatus).toBe(PaymentStatus.REFUNDED);
    });

    it('cannot be refunded twice by two staff pressing Refund together', async () => {
      const { order, gatewayOrderId } = await readyToPay();
      await webhook('payment.captured', gateway.pay(gatewayOrderId)).expect(200);

      const actor = { actorId: staffId };
      const refundsBefore = gateway.refunds.length;

      const results = await Promise.allSettled([
        payments.refund(order.id, {}, actor),
        payments.refund(order.id, {}, actor),
        payments.refund(order.id, {}, actor),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(gateway.refunds).toHaveLength(refundsBefore + 1);

      const row = await orderRow(order.id);
      expect(row.refunds.filter((refund) => refund.status !== 'FAILED')).toHaveLength(1);
      expect(row.paymentStatus).toBe(PaymentStatus.REFUNDED);
    });
  });
});

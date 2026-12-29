import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { UserRole } from '@caelens/database';
import cookieParser from 'cookie-parser';
import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * The security properties of the running API, against a real database.
 *
 * Unit tests prove each rule in isolation; these prove the rules are actually
 * wired in — that a guard is on the route, that the validation pipe is strict,
 * that a customer's id cannot be swapped for another's. Each `describe` is an
 * attack somebody will eventually try.
 *
 * The suite builds its own fixtures and removes them afterwards, so it runs
 * the same against an empty CI database and a developer's working one.
 */

const WEBHOOK_SECRET = 'e2e-webhook-secret-not-used-anywhere-else';
const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'a-long-enough-passphrase';

describe('Security (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  // Session cookies for three people.
  let alice = '';
  let bob = '';
  let admin = '';

  // Fixture ids, for clean-up.
  const created = {
    users: [] as string[],
    orders: [] as string[],
    categoryId: '',
    colorId: '',
    productId: '',
    variantId: '',
    zoneId: null as string | null,
  };

  let unitPricePaise = 0;

  beforeAll(async () => {
    // Configuration is read when the config module is first imported — not
    // when the app compiles — so the secret has to be in place before the
    // import, which is why AppModule is imported here rather than at the top.
    process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
    const { AppModule } = await import('../src/app.module');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);

    // --- Catalogue fixtures -----------------------------------------------
    const category = await prisma.category.create({
      data: { name: `Security ${RUN}`, slug: `security-${RUN}` },
    });
    const color = await prisma.color.create({
      data: { name: `Sec ${RUN}`, slug: `sec-${RUN}`, hexCode: '#123456' },
    });
    const product = await prisma.product.create({
      data: {
        name: `Security Shirt ${RUN}`,
        slug: `security-shirt-${RUN}`,
        description: 'Fixture.',
        status: 'PUBLISHED',
        publishedAt: new Date(),
        categoryId: category.id,
        basePrice: 199000,
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        sku: `SEC-${RUN}`.toUpperCase(),
        size: 'M',
        colorId: color.id,
        stockQuantity: 20,
      },
    });

    created.categoryId = category.id;
    created.colorId = color.id;
    created.productId = product.id;
    created.variantId = variant.id;
    unitPricePaise = product.basePrice;

    // A delivery zone to quote against — reusing the catch-all if one exists,
    // because only one may be the default.
    const existingDefault = await prisma.shippingZone.findFirst({ where: { isDefault: true } });
    if (!existingDefault) {
      const zone = await prisma.shippingZone.create({
        data: { name: `Security ${RUN}`, isDefault: true, feePaise: 4900 },
      });
      created.zoneId = zone.id;
    }

    // --- People ------------------------------------------------------------
    alice = await registerAndSignIn(`alice-${RUN}@example.test`);
    bob = await registerAndSignIn(`bob-${RUN}@example.test`);

    const adminEmail = `admin-${RUN}@example.test`;
    await registerAndSignIn(adminEmail);
    await prisma.user.update({ where: { email: adminEmail }, data: { role: UserRole.ADMIN } });
    // The role is in the token, so sign in again to get one that carries it.
    admin = await signIn(adminEmail);
  });

  afterAll(async () => {
    // Orders first: their items point at the variant.
    await prisma.order.deleteMany({ where: { id: { in: created.orders } } });
    await prisma.order.deleteMany({
      where: { contactEmail: { endsWith: `-${RUN}@example.test` } },
    });
    await prisma.productVariant.deleteMany({ where: { productId: created.productId } });
    await prisma.product.deleteMany({ where: { id: created.productId } });
    await prisma.color.deleteMany({ where: { id: created.colorId } });
    await prisma.category.deleteMany({ where: { id: created.categoryId } });
    if (created.zoneId) await prisma.shippingZone.delete({ where: { id: created.zoneId } });
    await prisma.user.deleteMany({ where: { email: { endsWith: `-${RUN}@example.test` } } });

    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    await app.close();
  });

  // -------------------------------------------------------------------------

  async function registerAndSignIn(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, firstName: 'Test' })
      .expect(201);

    return cookies(response.headers['set-cookie']);
  }

  async function signIn(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);

    return cookies(response.headers['set-cookie']);
  }

  function cookies(header: unknown): string {
    const list = (Array.isArray(header) ? header : [header]) as string[];
    return list.map((value) => value.split(';')[0]).join('; ');
  }

  const ADDRESS = {
    fullName: 'Test Shopper',
    phone: '9876543210',
    line1: '12 Residency Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560025',
  };

  async function placeOrder(cookie: string | null, email: string) {
    const call = request(app.getHttpServer())
      .post('/api/v1/orders')
      .send({
        items: [{ variantId: created.variantId, quantity: 1 }],
        paymentMethod: 'COD',
        address: ADDRESS,
        contactEmail: email,
        contactPhone: '9876543210',
        idempotencyKey: `test-${randomUUID()}`,
      });

    const response = await (cookie ? call.set('Cookie', cookie) : call).expect(201);
    const body = response.body as { id: string; orderNumber: string; trackingToken?: string };
    created.orders.push(body.id);
    return body;
  }

  // =========================================================================

  describe('the dashboard is staff-only', () => {
    const ADMIN_ROUTES = [
      '/api/v1/admin/orders',
      '/api/v1/admin/orders/counts',
      '/api/v1/admin/catalogue/products',
      '/api/v1/admin/shipping/zones',
      '/api/v1/admin/suppliers',
      '/api/v1/admin/fulfilment/payables',
      '/api/v1/admin/returns',
      '/api/v1/admin/homepage/campaigns',
    ];

    it.each(ADMIN_ROUTES)('%s refuses an anonymous caller', async (path) => {
      await request(app.getHttpServer()).get(path).expect(401);
    });

    it.each(ADMIN_ROUTES)('%s refuses a signed-in customer', async (path) => {
      await request(app.getHttpServer()).get(path).set('Cookie', alice).expect(403);
    });

    it.each(ADMIN_ROUTES)('%s admits an administrator', async (path) => {
      await request(app.getHttpServer()).get(path).set('Cookie', admin).expect(200);
    });

    it('will not let a customer issue a refund', async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/admin/payments/orders/${randomUUID()}/refund`)
        .set('Cookie', alice)
        .send({})
        .expect(403);
    });

    it('will not let a customer record a supplier payment', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/admin/fulfilment/settlements')
        .set('Cookie', alice)
        .send({ payableIds: [randomUUID()], reference: 'UTR' })
        .expect(403);
    });
  });

  describe("one customer cannot reach another's data", () => {
    let aliceOrder = '';
    let aliceAddressId = '';

    beforeAll(async () => {
      aliceOrder = (await placeOrder(alice, `alice-${RUN}@example.test`)).orderNumber;

      const address = await request(app.getHttpServer())
        .post('/api/v1/addresses')
        .set('Cookie', alice)
        .send(ADDRESS)
        .expect(201);

      aliceAddressId = (address.body as { id: string }).id;
    });

    it('lets Alice read her own order', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/orders/${aliceOrder}`)
        .set('Cookie', alice)
        .expect(200);
    });

    it("does not let Bob read Alice's order — and does not confirm it exists", async () => {
      // 404, not 403: a 403 would tell Bob the order number is real.
      await request(app.getHttpServer())
        .get(`/api/v1/orders/${aliceOrder}`)
        .set('Cookie', bob)
        .expect(404);
    });

    it("does not let Bob cancel Alice's order", async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/orders/${aliceOrder}/cancel`)
        .set('Cookie', bob)
        .send({})
        .expect(404);
    });

    it("does not list Alice's orders to Bob", async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/orders')
        .set('Cookie', bob)
        .expect(200);

      const numbers = (response.body as Array<{ orderNumber: string }>).map((o) => o.orderNumber);
      expect(numbers).not.toContain(aliceOrder);
    });

    it("does not let Bob edit Alice's address", async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/addresses/${aliceAddressId}`)
        .set('Cookie', bob)
        .send({ ...ADDRESS, line1: 'Somewhere else' })
        .expect(404);
    });

    it("does not let Bob delete Alice's address", async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/addresses/${aliceAddressId}`)
        .set('Cookie', bob)
        .expect(404);
    });

    it("does not let Bob ship an order to Alice's saved address", async () => {
      await request(app.getHttpServer())
        .post('/api/v1/orders')
        .set('Cookie', bob)
        .send({
          items: [{ variantId: created.variantId, quantity: 1 }],
          paymentMethod: 'COD',
          addressId: aliceAddressId,
          contactEmail: `bob-${RUN}@example.test`,
          contactPhone: '9876543210',
          idempotencyKey: `test-${randomUUID()}`,
        })
        .expect(404);
    });
  });

  describe('guest orders are found only with both halves', () => {
    let guestOrder = '';
    const guestEmail = `guest-${RUN}@example.test`;

    beforeAll(async () => {
      guestOrder = (await placeOrder(null, guestEmail)).orderNumber;
    });

    it('finds the order with the right number and email', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/orders/track')
        .send({ orderNumber: guestOrder, contactEmail: guestEmail })
        .expect(201);
    });

    it('gives the same answer for a wrong email as for a wrong number', async () => {
      const wrongEmail = await request(app.getHttpServer())
        .post('/api/v1/orders/track')
        .send({ orderNumber: guestOrder, contactEmail: `someone-${RUN}@example.test` })
        .expect(404);

      const wrongNumber = await request(app.getHttpServer())
        .post('/api/v1/orders/track')
        .send({ orderNumber: 'CL-0000-99999', contactEmail: guestEmail })
        .expect(404);

      expect((wrongEmail.body as { message: string }).message).toBe(
        (wrongNumber.body as { message: string }).message,
      );
    });

    it('refuses a made-up tracking token', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/orders/tracked?token=not-a-real-token')
        .expect(404);
    });
  });

  describe('the browser cannot set a price', () => {
    it('rejects a price field outright', async () => {
      // The validation pipe forbids properties a DTO does not declare, so a
      // tampered request is refused rather than silently stripped.
      await request(app.getHttpServer())
        .post('/api/v1/orders')
        .send({
          items: [{ variantId: created.variantId, quantity: 1, unitPricePaise: 1 }],
          paymentMethod: 'COD',
          address: ADDRESS,
          contactEmail: `tamper-${RUN}@example.test`,
          contactPhone: '9876543210',
          idempotencyKey: `test-${randomUUID()}`,
        })
        .expect(400);
    });

    it('charges the catalogue price whatever the bag displayed', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/checkout/quote')
        .send({
          items: [{ variantId: created.variantId, quantity: 1, displayedUnitPricePaise: 1 }],
        })
        .expect(201);

      const body = response.body as {
        lines: Array<{ unitPricePaise: number }>;
        adjustments: Array<{ kind: string }>;
      };

      expect(body.lines[0]!.unitPricePaise).toBe(unitPricePaise);
      expect(body.adjustments.map((a) => a.kind)).toContain('PRICE_CHANGED');
    });
  });

  describe('accounts cannot be granted privileges at sign-up', () => {
    it('rejects a role field on registration', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: `escalate-${RUN}@example.test`,
          password: PASSWORD,
          role: 'ADMIN',
        })
        .expect(400);
    });
  });

  describe('payment confirmations must be signed', () => {
    const body = JSON.stringify({ event: 'payment.captured', payload: {} });
    const sign = (raw: string, secret: string) =>
      createHmac('sha256', secret).update(raw).digest('hex');

    it('refuses a webhook with no signature', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/webhooks/razorpay')
        .set('content-type', 'application/json')
        .set('x-razorpay-event-id', `evt_${RUN}_1`)
        .send(body)
        .expect(401);
    });

    it('refuses a webhook signed with the wrong secret', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/webhooks/razorpay')
        .set('content-type', 'application/json')
        .set('x-razorpay-event-id', `evt_${RUN}_2`)
        .set('x-razorpay-signature', sign(body, 'not-the-secret'))
        .send(body)
        .expect(401);
    });

    it('accepts one signed with the right secret', async () => {
      // An event type the handler ignores, so the test does not depend on
      // reaching Razorpay's API.
      const ignored = JSON.stringify({ event: 'subscription.charged', payload: {} });

      await request(app.getHttpServer())
        .post('/api/v1/webhooks/razorpay')
        .set('content-type', 'application/json')
        .set('x-razorpay-event-id', `evt_${RUN}_3`)
        .set('x-razorpay-signature', sign(ignored, WEBHOOK_SECRET))
        .send(ignored)
        .expect(200);

      await prisma.webhookEvent.deleteMany({ where: { eventId: `evt_${RUN}_3` } });
    });

    it('refuses a Checkout confirmation for an order that was never started', async () => {
      const order = await placeOrder(null, `confirm-${RUN}@example.test`);

      await request(app.getHttpServer())
        .post('/api/v1/payments/confirm')
        .send({
          orderNumber: order.orderNumber,
          razorpayPaymentId: 'pay_forged123',
          razorpaySignature: 'a'.repeat(64),
        })
        .expect(400);

      const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(stored.paymentStatus).toBe('PENDING');
    });
  });

  describe('session cookies', () => {
    it('are HttpOnly and SameSite=Lax', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: `alice-${RUN}@example.test`, password: PASSWORD })
        .expect(200);

      const setCookie = response.headers['set-cookie'] as unknown as string[];

      for (const cookie of setCookie) {
        expect(cookie).toMatch(/HttpOnly/i);
        expect(cookie).toMatch(/SameSite=Lax/i);
      }
    });
  });
});

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { UserRole } from '@caelens/database';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Coupons, against the running API and a real database.
 *
 * The arithmetic is unit-tested in coupon-rules.spec.ts. These prove the
 * limits hold where it matters — in the order transaction, with the coupon
 * row locked — and that nothing a browser sends can make a coupon worth more
 * than the server says. Each `describe` is a way somebody will try to get a
 * discount they are not entitled to.
 */

const RUN = randomUUID().slice(0, 8);

/** The parts of the API's answers these tests read. */
interface QuoteBody {
  coupon: { code: string; applied: boolean; discountPaise: number; message: string | null };
  totals: { discountPaise: number };
}
interface OrderBody {
  id: string;
  couponCode: string | null;
  totals: { subtotalPaise: number; discountPaise: number };
}
interface ErrorBody {
  message: string;
}

const bodyOf = <T>(response: { body: unknown }) => response.body as T;
const PASSWORD = 'a-long-enough-passphrase';
const UNIT_PRICE = 250000; // ₹2,500

describe('Coupons (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  let shopper = '';
  let admin = '';
  /** The dev database's own homepage coupon, if any, to restore afterwards. */
  let featuredBefore: string | null = null;

  const created = {
    categoryId: '',
    colorId: '',
    productId: '',
    variantId: '',
    zoneId: null as string | null,
  };

  const code = (name: string) => `${name}${RUN}`.toUpperCase().slice(0, 32);
  const email = (name: string) => `${name}-${RUN}@example.test`;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module');

    // These tests place a few dozen orders a minute from one address, which
    // the order rate limit rightly refuses. It is switched off for this suite
    // only, by a counter that never fills: what is under test here is the
    // coupon limits, and every other suite runs with the real one.
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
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

    const category = await prisma.category.create({
      data: { name: `Coupons ${RUN}`, slug: `coupons-${RUN}` },
    });
    const color = await prisma.color.create({
      data: { name: `Cpn ${RUN}`, slug: `cpn-${RUN}`, hexCode: '#654321' },
    });
    const product = await prisma.product.create({
      data: {
        name: `Coupon Shirt ${RUN}`,
        slug: `coupon-shirt-${RUN}`,
        description: 'Fixture.',
        status: 'PUBLISHED',
        publishedAt: new Date(),
        categoryId: category.id,
        basePrice: UNIT_PRICE,
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        sku: `CPN-${RUN}`.toUpperCase(),
        size: 'M',
        colorId: color.id,
        stockQuantity: 50,
      },
    });

    created.categoryId = category.id;
    created.colorId = color.id;
    created.productId = product.id;
    created.variantId = variant.id;

    const existingDefault = await prisma.shippingZone.findFirst({ where: { isDefault: true } });
    if (!existingDefault) {
      const zone = await prisma.shippingZone.create({
        data: { name: `Coupons ${RUN}`, isDefault: true, feePaise: 4900 },
      });
      created.zoneId = zone.id;
    }

    shopper = await registerAndSignIn(email('shopper'));
    featuredBefore =
      (await prisma.coupon.findFirst({ where: { featuredOnHomepage: true } }))?.id ?? null;

    await registerAndSignIn(email('admin'));
    await prisma.user.update({ where: { email: email('admin') }, data: { role: UserRole.ADMIN } });
    admin = await signIn(email('admin'));
  });

  afterAll(async () => {
    // Give the homepage banner back to whichever coupon had it before.
    if (featuredBefore) {
      await prisma.coupon.updateMany({
        where: { featuredOnHomepage: true, id: { not: featuredBefore } },
        data: { featuredOnHomepage: false },
      });
      await prisma.coupon.update({
        where: { id: featuredBefore },
        data: { featuredOnHomepage: true },
      });
    }

    // Orders first (their redemptions go with them), then the coupons they used.
    await prisma.order.deleteMany({
      where: { contactEmail: { endsWith: `-${RUN}@example.test` } },
    });
    await prisma.coupon.deleteMany({ where: { code: { endsWith: RUN.toUpperCase() } } });
    await prisma.productVariant.deleteMany({ where: { productId: created.productId } });
    await prisma.product.deleteMany({ where: { id: created.productId } });
    await prisma.color.deleteMany({ where: { id: created.colorId } });
    await prisma.category.deleteMany({ where: { id: created.categoryId } });
    if (created.zoneId) await prisma.shippingZone.delete({ where: { id: created.zoneId } });
    await prisma.user.deleteMany({ where: { email: { endsWith: `-${RUN}@example.test` } } });
    await app.close();
  });

  // -------------------------------------------------------------------------

  async function registerAndSignIn(address: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: address, password: PASSWORD, firstName: 'Test' })
      .expect(201);
    return cookies(response.headers['set-cookie']);
  }

  async function signIn(address: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: address, password: PASSWORD })
      .expect(200);
    return cookies(response.headers['set-cookie']);
  }

  function cookies(header: unknown): string {
    const list = (Array.isArray(header) ? header : [header]) as string[];
    return list.map((value) => value.split(';')[0]).join('; ');
  }

  /** Makes a coupon directly, so each test owns its own. */
  async function coupon(
    name: string,
    terms: Partial<{
      kind: 'PERCENT' | 'FIXED';
      percentOff: number | null;
      amountOffPaise: number | null;
      usageLimit: number | null;
      perCustomerLimit: number | null;
      minSubtotalPaise: number;
    }> = {},
  ): Promise<string> {
    const value = code(name);
    await prisma.coupon.create({
      data: {
        code: value,
        description: `${name} test coupon`,
        kind: terms.kind ?? 'PERCENT',
        percentOff: terms.kind === 'FIXED' ? null : (terms.percentOff ?? 10),
        amountOffPaise: terms.kind === 'FIXED' ? (terms.amountOffPaise ?? 20000) : null,
        usageLimit: terms.usageLimit ?? null,
        perCustomerLimit: terms.perCustomerLimit === undefined ? 1 : terms.perCustomerLimit,
        minSubtotalPaise: terms.minSubtotalPaise ?? 0,
      },
    });
    return value;
  }

  const ADDRESS = {
    fullName: 'Test Shopper',
    phone: '9876543210',
    line1: '12 Residency Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560025',
  };

  function order(
    contactEmail: string,
    couponCode: string | undefined,
    options: { cookie?: string; paymentMethod?: 'COD' | 'PREPAID'; extra?: object } = {},
  ) {
    const call = request(app.getHttpServer())
      .post('/api/v1/orders')
      .send({
        items: [{ variantId: created.variantId, quantity: 1 }],
        paymentMethod: options.paymentMethod ?? 'COD',
        address: ADDRESS,
        contactEmail,
        contactPhone: '9876543210',
        idempotencyKey: `test-${randomUUID()}`,
        ...(couponCode ? { couponCode } : {}),
        ...options.extra,
      });
    return options.cookie ? call.set('Cookie', options.cookie) : call;
  }

  // =========================================================================

  describe('the server decides what a coupon is worth', () => {
    it('quotes 10% of the catalogue price, however the code was typed', async () => {
      const value = await coupon('quote');

      const response = await request(app.getHttpServer())
        .post('/api/v1/checkout/quote')
        .send({
          items: [{ variantId: created.variantId, quantity: 2, displayedUnitPricePaise: 1 }],
          couponCode: `  ${value.toLowerCase()} `,
        })
        .expect(201);

      expect(bodyOf<QuoteBody>(response).coupon).toMatchObject({
        code: value,
        applied: true,
        discountPaise: 50000,
      });
      expect(bodyOf<QuoteBody>(response).totals.discountPaise).toBe(50000);
    });

    it('explains an unknown code without failing the quote', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/checkout/quote')
        .send({
          items: [{ variantId: created.variantId, quantity: 1 }],
          couponCode: 'NOPE-NOT-REAL',
        })
        .expect(201);

      expect(bodyOf<QuoteBody>(response).coupon).toMatchObject({
        applied: false,
        discountPaise: 0,
      });
      expect(bodyOf<QuoteBody>(response).coupon.message).toMatch(/isn't valid/);
      expect(bodyOf<QuoteBody>(response).totals.discountPaise).toBe(0);
    });

    it('records the discount and the code on the order', async () => {
      const value = await coupon('placed');

      const response = await order(email('placed'), value.toLowerCase()).expect(201);

      expect(bodyOf<OrderBody>(response).couponCode).toBe(value);
      expect(bodyOf<OrderBody>(response).totals).toMatchObject({
        subtotalPaise: UNIT_PRICE,
        discountPaise: 25000,
      });

      const redemption = await prisma.couponRedemption.findUnique({
        where: { orderId: bodyOf<OrderBody>(response).id },
      });
      expect(redemption).toMatchObject({ discountPaise: 25000, email: email('placed') });
    });

    it('refuses a discount figure sent by the browser', async () => {
      const value = await coupon('forged');

      await order(email('forged'), value, { extra: { discountPaise: 249900 } }).expect(400);
    });

    it('refuses an order with a code that does not apply, rather than placing it without', async () => {
      const value = await coupon('minimum', { minSubtotalPaise: 500000 });

      const response = await order(email('minimum'), value).expect(400);
      expect(bodyOf<ErrorBody>(response).message).toMatch(/needs a bag of at least/);
    });
  });

  describe('a customer cannot use a single-use coupon twice', () => {
    it('stops the second order from the same email', async () => {
      const value = await coupon('once');

      await order(email('once'), value).expect(201);
      const second = await order(email('once'), value).expect(400);

      expect(bodyOf<ErrorBody>(second).message).toMatch(/already used/);
    });

    it('stops it signed in and again as a guest with the same email', async () => {
      const value = await coupon('guest');

      await order(email('shopper'), value, { cookie: shopper }).expect(201);
      await order(email('shopper'), value).expect(400);
    });

    it('counts it once more after the first order is cancelled', async () => {
      const value = await coupon('cancel');

      const first = await order(email('cancel'), value).expect(201);
      await order(email('cancel'), value).expect(400);

      await prisma.order.update({
        where: { id: bodyOf<OrderBody>(first).id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });

      await order(email('cancel'), value).expect(201);
    });

    it('frees it when an online payment never arrived inside the hold window', async () => {
      const value = await coupon('abandon');

      const first = await order(email('abandon'), value, { paymentMethod: 'PREPAID' }).expect(201);
      await order(email('abandon'), value).expect(400);

      // Move the abandoned order back past the payment window.
      await prisma.order.update({
        where: { id: bodyOf<OrderBody>(first).id },
        data: { placedAt: new Date(Date.now() - 31 * 60_000) },
      });

      await order(email('abandon'), value).expect(201);
    });
  });

  describe('a limited coupon cannot be over-used by racing', () => {
    it('lets exactly one of five simultaneous orders take the last use', async () => {
      const value = await coupon('race', { usageLimit: 1, perCustomerLimit: null });

      const results = await Promise.all(
        [1, 2, 3, 4, 5].map((n) => order(email(`race${n}`), value)),
      );

      const statuses = results.map((response) => response.status).sort();
      expect(statuses).toEqual([201, 400, 400, 400, 400]);

      const uses = await prisma.couponRedemption.count({ where: { coupon: { code: value } } });
      expect(uses).toBe(1);
    });
  });

  describe('coupons are managed by staff only', () => {
    it('refuses a customer and a stranger', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/coupons').expect(401);
      await request(app.getHttpServer())
        .get('/api/v1/admin/coupons')
        .set('Cookie', shopper)
        .expect(403);
      await request(app.getHttpServer())
        .post('/api/v1/admin/coupons')
        .set('Cookie', shopper)
        .send({ code: code('sneaky'), description: 'Free stuff', kind: 'PERCENT', percentOff: 90 })
        .expect(403);
    });

    it('lets staff create one, normalising the code', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/admin/coupons')
        .set('Cookie', admin)
        .send({
          code: code('made').toLowerCase(),
          description: '₹200 off',
          kind: 'FIXED',
          amountOffPaise: 20000,
        })
        .expect(201);

      expect(response.body).toMatchObject({ code: code('made'), state: 'LIVE', timesUsed: 0 });
    });

    it('refuses more than 90% off, and a percentage coupon with no percentage', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/admin/coupons')
        .set('Cookie', admin)
        .send({ code: code('greedy'), description: 'Too much', kind: 'PERCENT', percentOff: 100 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/v1/admin/coupons')
        .set('Cookie', admin)
        .send({ code: code('empty'), description: 'Nothing', kind: 'PERCENT' })
        .expect(400);
    });

    it('switches off a used coupon rather than deleting it', async () => {
      const value = await coupon('keep');
      await order(email('keep'), value).expect(201);
      const { id } = await prisma.coupon.findUniqueOrThrow({ where: { code: value } });

      const response = await request(app.getHttpServer())
        .delete(`/api/v1/admin/coupons/${id}`)
        .set('Cookie', admin)
        .expect(200);

      expect(response.body).toEqual({ deleted: false });
      expect(await prisma.coupon.findUnique({ where: { id } })).toMatchObject({ isActive: false });
      await order(email('keep2'), value).expect(400);
    });

    it('still treats a coupon as used when its only order was cancelled', async () => {
      const value = await coupon('voided');
      const placed = await order(email('voided'), value).expect(201);
      await prisma.order.update({
        where: { id: bodyOf<OrderBody>(placed).id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });

      // Nothing counts against its limits any more, but the cancelled order
      // still refers to it: the dashboard must know it cannot be deleted or
      // renamed, or it would offer what the server then refuses.
      const list = await request(app.getHttpServer())
        .get('/api/v1/admin/coupons')
        .set('Cookie', admin)
        .expect(200);
      const listed = bodyOf<Array<{ code: string; timesUsed: number; everUsed: boolean }>>(
        list,
      ).find((entry) => entry.code === value);
      expect(listed).toMatchObject({ timesUsed: 0, everUsed: true });

      const { id } = await prisma.coupon.findUniqueOrThrow({ where: { code: value } });
      const removed = await request(app.getHttpServer())
        .delete(`/api/v1/admin/coupons/${id}`)
        .set('Cookie', admin)
        .expect(200);
      expect(removed.body).toEqual({ deleted: false });
    });
  });

  describe('the homepage banner shows one live coupon', () => {
    const featured = async () =>
      bodyOf<{ coupon: Record<string, unknown> | null }>(
        await request(app.getHttpServer()).get('/api/v1/coupons/featured').expect(200),
      ).coupon;

    const save = (id: string | null, name: string, extra: object = {}) => {
      const body = {
        code: code(name),
        description: `${name} on the homepage`,
        kind: 'PERCENT',
        percentOff: 15,
        minSubtotalPaise: 200000,
        featuredOnHomepage: true,
        ...extra,
      };
      const call = id
        ? request(app.getHttpServer()).put(`/api/v1/admin/coupons/${id}`)
        : request(app.getHttpServer()).post('/api/v1/admin/coupons');
      return call.set('Cookie', admin).send(body);
    };

    it('moves the banner to the coupon just chosen, and shows only what a shopper needs', async () => {
      const first = bodyOf<{ id: string }>(await save(null, 'bannerone').expect(201));
      const second = bodyOf<{ id: string }>(await save(null, 'bannertwo').expect(201));

      const flags = await prisma.coupon.findMany({
        where: { id: { in: [first.id, second.id] } },
        select: { id: true, featuredOnHomepage: true },
      });
      expect(flags.find((row) => row.id === first.id)?.featuredOnHomepage).toBe(false);
      expect(flags.find((row) => row.id === second.id)?.featuredOnHomepage).toBe(true);

      // Public, and nothing about limits or usage.
      expect(await featured()).toEqual({
        code: code('bannertwo'),
        description: 'bannertwo on the homepage',
        endsAt: null,
        minSubtotalPaise: 200000,
      });

      // Editing the first back onto the homepage takes it from the second.
      await save(first.id, 'bannerone').expect(200);
      expect((await featured())?.code).toBe(code('bannerone'));
    });

    it('hides the banner while the chosen coupon is not live', async () => {
      const { id } = bodyOf<{ id: string }>(await save(null, 'bannerlater').expect(201));

      await save(id, 'bannerlater', { isActive: false }).expect(200);
      expect(await featured()).toBeNull();

      const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
      await save(id, 'bannerlater', { startsAt: tomorrow }).expect(200);
      expect(await featured()).toBeNull();

      await save(id, 'bannerlater').expect(200);
      expect((await featured())?.code).toBe(code('bannerlater'));
    });

    it('is refused by the database if two are ever marked at once', async () => {
      await save(null, 'bannerdb').expect(201);
      const other = await coupon('bannerdbtwo');

      await expect(
        prisma.coupon.update({ where: { code: other }, data: { featuredOnHomepage: true } }),
      ).rejects.toThrow();
    });
  });
});

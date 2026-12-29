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
 * Best sellers and the dashboard overview, against a real database.
 *
 * The database may already hold orders, so every assertion is about what
 * these orders changed, or about where these products rank against each
 * other — never about absolute totals.
 */

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'a-long-enough-passphrase';
const UNIT_PRICE = 100000; // ₹1,000

interface Overview {
  orders: { today: number; thisMonth: number; awaitingPayment: number; awaitingDispatch: number };
  sales: { thisMonthPaise: number; allTimePaise: number };
  bestSellers: Array<{ productId: string; units: number; revenuePaise: number }>;
}
interface Card {
  id: string;
  slug: string;
}

const bodyOf = <T>(response: { body: unknown }) => response.body as T;

describe('Best sellers and the overview (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin = '';
  let customer = '';

  const created = {
    categoryId: '',
    colorId: '',
    zoneId: null as string | null,
    products: {} as Record<'a' | 'b' | 'c' | 'd', { productId: string; variantId: string }>,
  };

  const email = (name: string) => `${name}-${RUN}@example.test`;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module');

    // A handful of orders from one address; the order rate limit is not what
    // is under test here.
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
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
      data: { name: `Reports ${RUN}`, slug: `reports-${RUN}` },
    });
    const color = await prisma.color.create({
      data: { name: `Rpt ${RUN}`, slug: `rpt-${RUN}`, hexCode: '#123456' },
    });
    created.categoryId = category.id;
    created.colorId = color.id;

    for (const key of ['a', 'b', 'c', 'd'] as const) {
      const product = await prisma.product.create({
        data: {
          name: `Report ${key.toUpperCase()} ${RUN}`,
          slug: `report-${key}-${RUN}`,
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
          sku: `RPT-${key}-${RUN}`.toUpperCase(),
          size: 'M',
          colorId: color.id,
          stockQuantity: 100,
        },
      });
      created.products[key] = { productId: product.id, variantId: variant.id };
    }

    const existingDefault = await prisma.shippingZone.findFirst({ where: { isDefault: true } });
    if (!existingDefault) {
      const zone = await prisma.shippingZone.create({
        data: { name: `Reports ${RUN}`, isDefault: true, feePaise: 4900 },
      });
      created.zoneId = zone.id;
    }

    customer = await registerAndSignIn(email('customer'));
    await registerAndSignIn(email('admin'));
    await prisma.user.update({ where: { email: email('admin') }, data: { role: UserRole.ADMIN } });
    admin = await signIn(email('admin'));
  });

  afterAll(async () => {
    const productIds = Object.values(created.products).map((entry) => entry.productId);
    await prisma.order.deleteMany({
      where: { contactEmail: { endsWith: `-${RUN}@example.test` } },
    });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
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

  async function order(
    key: 'a' | 'b' | 'c' | 'd',
    quantity: number,
    paymentMethod: 'COD' | 'PREPAID' = 'COD',
  ): Promise<{ id: string; totals: { totalPaise: number } }> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .send({
        items: [{ variantId: created.products[key].variantId, quantity }],
        paymentMethod,
        address: {
          fullName: 'Test Shopper',
          phone: '9876543210',
          line1: '12 Residency Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560025',
        },
        contactEmail: email(`buyer-${key}`),
        contactPhone: '9876543210',
        idempotencyKey: `test-${randomUUID()}`,
      })
      .expect(201);
    return bodyOf(response);
  }

  async function overview(): Promise<Overview> {
    const response = await request(app.getHttpServer())
      .get('/api/v1/admin/overview')
      .set('Cookie', admin)
      .expect(200);
    return bodyOf<Overview>(response);
  }

  // =========================================================================

  it('counts paid and cash orders, and nothing cancelled or unpaid', async () => {
    const before = await overview();

    const a1 = await order('a', 10);
    const a2 = await order('a', 10);
    const b = await order('b', 10);
    await order('c', 10, 'PREPAID'); // never paid
    const d = await order('d', 10);
    await prisma.order.update({
      where: { id: d.id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });

    const after = await overview();
    const booked = a1.totals.totalPaise + a2.totals.totalPaise + b.totals.totalPaise;

    expect(after.orders.today - before.orders.today).toBe(3);
    expect(after.orders.thisMonth - before.orders.thisMonth).toBe(3);
    expect(after.sales.thisMonthPaise - before.sales.thisMonthPaise).toBe(booked);
    expect(after.sales.allTimePaise - before.sales.allTimePaise).toBe(booked);
    // The unpaid online order waits for payment; the cash ones wait for dispatch.
    expect(after.orders.awaitingPayment - before.orders.awaitingPayment).toBe(1);
    expect(after.orders.awaitingDispatch - before.orders.awaitingDispatch).toBe(3);

    const ranked = after.bestSellers.map((row) => row.productId);
    const top = after.bestSellers.find((row) => row.productId === created.products.a.productId);
    expect(top).toMatchObject({ units: 20, revenuePaise: 20 * UNIT_PRICE });
    expect(ranked).not.toContain(created.products.c.productId);
    expect(ranked).not.toContain(created.products.d.productId);
  });

  it('ranks the storefront best sellers the same way', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/products/best-sellers')
      .expect(200);
    const ids = bodyOf<Card[]>(response).map((card) => card.id);

    // A sold 20 and B 10, so A comes first; C was never paid for and D was
    // cancelled, so neither has sold anything.
    expect(ids).toContain(created.products.a.productId);
    if (ids.includes(created.products.b.productId)) {
      expect(ids.indexOf(created.products.a.productId)).toBeLessThan(
        ids.indexOf(created.products.b.productId),
      );
    }
    expect(ids).not.toContain(created.products.c.productId);
    expect(ids).not.toContain(created.products.d.productId);
  });

  it('drops a best seller that has since been archived', async () => {
    await prisma.product.update({
      where: { id: created.products.a.productId },
      data: { status: 'ARCHIVED' },
    });

    const response = await request(app.getHttpServer())
      .get('/api/v1/products/best-sellers')
      .expect(200);
    expect(bodyOf<Card[]>(response).map((card) => card.id)).not.toContain(
      created.products.a.productId,
    );

    // The dashboard still shows what sold, archived or not.
    const after = await overview();
    expect(after.bestSellers.map((row) => row.productId)).toContain(created.products.a.productId);
  });

  it('keeps the overview to staff', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/overview').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/overview')
      .set('Cookie', customer)
      .expect(403);
  });
});

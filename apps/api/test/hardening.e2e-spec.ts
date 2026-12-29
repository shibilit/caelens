import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { DiscoveryModule, DiscoveryService, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import { UserRole } from '@caelens/database';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { PasswordService } from '../src/auth/password.service';
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Attacks on sign-in, sessions and the dashboard, against a real database.
 *
 * These are the checks that keep the site's defences from quietly wearing off:
 * if somebody adds a route and forgets to protect it, or loosens a guard, one of
 * these fails. Each block is an attack somebody will eventually try.
 */

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'a-long-enough-passphrase';
const EMAIL = (name: string) => `${name}-${RUN}@example.test`;

/**
 * Every route that anyone, signed in or not, may call.
 *
 * Adding a public route means adding it here, which is the point: it has to be
 * a decision somebody made, not an `@Public` that slipped in.
 */
const PUBLIC_ROUTES = [
  'GET /api/v1/announcements/current',
  'GET /api/v1/banner',
  'GET /api/v1/categories',
  'GET /api/v1/checkout/options',
  'GET /api/v1/collections/:slug',
  'GET /api/v1/colors',
  'GET /api/v1/coupons/featured',
  'GET /api/v1/health',
  'GET /api/v1/health/live',
  'GET /api/v1/homepage/active-campaign',
  'GET /api/v1/homepage/campaigns/:slug',
  'GET /api/v1/homepage/campaigns/rail',
  'GET /api/v1/homepage/hero',
  'GET /api/v1/orders/tracked',
  'GET /api/v1/products',
  'GET /api/v1/products/:slug',
  'GET /api/v1/products/:slug/related',
  'GET /api/v1/products/best-sellers',
  'GET /api/v1/products/filters',
  'GET /api/v1/shipping/quote',
  'GET /api/v1/shipping/zones',
  'POST /api/v1/auth/confirm-email',
  'POST /api/v1/auth/forgot-password',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/logout',
  'POST /api/v1/auth/mfa/enable',
  'POST /api/v1/auth/mfa/setup',
  'POST /api/v1/auth/mfa/verify',
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/reset-password',
  'POST /api/v1/checkout/quote',
  'POST /api/v1/newsletter/confirm',
  'POST /api/v1/newsletter/one-click',
  'POST /api/v1/newsletter/subscribe',
  'POST /api/v1/newsletter/unsubscribe',
  'POST /api/v1/orders',
  'POST /api/v1/orders/track',
  'POST /api/v1/orders/tracked/cancel',
  'POST /api/v1/payments/checkout-session',
  'POST /api/v1/payments/confirm',
  'POST /api/v1/payments/verify',
  'POST /api/v1/products/stock-alerts',
  'POST /api/v1/webhooks/razorpay',
].sort();

describe('Hardening (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let passwords: PasswordService;
  let jwt: JwtService;
  let secret: string;
  let counter = 0;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      // DiscoveryModule is only here so the test can list the routes.
      imports: [AppModule, DiscoveryModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    // As in production, the address a request came from is read from the proxy's
    // header. Here that lets each call pretend to come from a different visitor,
    // so the per-visitor limit does not get in the way of what is being tested.
    (app.getHttpAdapter().getInstance() as { set: (name: string, value: unknown) => void }).set(
      'trust proxy',
      1,
    );
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    prisma = app.get(PrismaService);
    passwords = app.get(PasswordService);
    jwt = app.get(JwtService);
    secret = app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET');
  });

  afterAll(async () => {
    await prisma.loginAttempt.deleteMany({
      where: { email: { endsWith: `-${RUN}@example.test` } },
    });
    await prisma.user.deleteMany({ where: { email: { endsWith: `-${RUN}@example.test` } } });
    await app.close();
  });

  /** A fresh visitor address for every call. */
  function visitor(): string {
    counter += 1;
    return `10.${Math.floor(counter / 250) % 250}.${counter % 250}.7`;
  }

  async function makeUser(name: string, role: UserRole = UserRole.CUSTOMER) {
    return prisma.user.create({
      data: {
        email: EMAIL(name),
        passwordHash: await passwords.hash(PASSWORD),
        role,
        firstName: name,
      },
    });
  }

  function login(email: string, password: string) {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', visitor())
      .send({ email, password });
  }

  async function signInAs(email: string): Promise<string> {
    const response = await login(email, PASSWORD).expect(200);
    const list = response.headers['set-cookie'] as unknown as string[];
    return list.map((value) => value.split(';')[0]).join('; ');
  }

  // =========================================================================

  describe('every route is protected unless it was made public on purpose', () => {
    interface Route {
      key: string;
      method: string;
      url: string;
      isPublic: boolean;
      roles: UserRole[] | undefined;
    }

    function routes(): Route[] {
      const discovery = app.get(DiscoveryService);
      const reflector = app.get(Reflector);
      const found: Route[] = [];

      for (const wrapper of discovery.getControllers()) {
        const instance = wrapper.instance as object | undefined;
        const metatype = wrapper.metatype as (new (...args: never[]) => unknown) | null;
        if (!instance || !metatype) continue;

        const base = Reflect.getMetadata(PATH_METADATA, metatype) as string | undefined;
        const prototype = Object.getPrototypeOf(instance) as Record<string, unknown>;

        for (const name of Object.getOwnPropertyNames(prototype)) {
          // Read through the descriptor, so a getter is skipped rather than run.
          const handler = Object.getOwnPropertyDescriptor(prototype, name)?.value as unknown;
          if (typeof handler !== 'function' || name === 'constructor') continue;

          const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
          if (method === undefined) continue;

          const path = Reflect.getMetadata(PATH_METADATA, handler) as string;
          const join = (...parts: Array<string | undefined>) =>
            parts
              .filter((part): part is string => Boolean(part && part !== '/'))
              .map((part) => part.replace(/^\/|\/$/g, ''))
              .join('/');

          const template = `/api/v1/${join(base, path)}`;
          const verb = RequestMethod[method]!;

          found.push({
            key: `${verb} ${template}`,
            method: verb.toLowerCase(),
            // Placeholders become values that cannot match anything real.
            url: template.replace(/:[A-Za-z]+/g, randomUUID()),
            isPublic: reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, metatype]),
            roles: reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
              handler,
              metatype,
            ]),
          });
        }
      }

      return found;
    }

    it('lists exactly the public routes that were agreed', () => {
      const actual = routes()
        .filter((route) => route.isPublic)
        .map((route) => route.key)
        .sort();

      // A new `@Public` route fails here until it is added to PUBLIC_ROUTES.
      expect(actual).toEqual(PUBLIC_ROUTES);
    });

    it('turns away anyone who is not signed in from every other route', async () => {
      const protectedRoutes = routes().filter((route) => !route.isPublic);
      expect(protectedRoutes.length).toBeGreaterThan(80);

      const failures: string[] = [];

      for (const route of protectedRoutes) {
        const response = await request(app.getHttpServer())
          [route.method as 'get'](route.url)
          .set('X-Forwarded-For', visitor());

        if (response.status !== 401) failures.push(`${route.key} answered ${response.status}`);
      }

      expect(failures).toEqual([]);
    });

    it('turns away a customer from every staff-only route', async () => {
      const customer = await makeUser('sweep-customer');
      const cookie = await signInAs(customer.email);

      const staffRoutes = routes().filter((route) => !route.isPublic && route.roles?.length);
      expect(staffRoutes.length).toBeGreaterThan(60);

      const failures: string[] = [];

      for (const route of staffRoutes) {
        const response = await request(app.getHttpServer())
          [route.method as 'get'](route.url)
          .set('Cookie', cookie)
          .set('X-Forwarded-For', visitor());

        if (response.status !== 403) failures.push(`${route.key} answered ${response.status}`);
      }

      expect(failures).toEqual([]);
    });

    it('keeps every dashboard route behind a staff role', () => {
      const unguarded = routes()
        .filter((route) => route.key.includes('/admin/') && !route.roles?.length)
        .map((route) => route.key);

      expect(unguarded).toEqual([]);
    });
  });

  // =========================================================================

  describe('guessing passwords from many places at once', () => {
    it('locks an address after enough wrong passwords, even when each comes from a new visitor', async () => {
      const user = await makeUser('target');

      for (let attempt = 1; attempt <= 15; attempt += 1) {
        await login(user.email, `wrong-password-${attempt}`).expect(401);
      }

      // Locked: the right password is refused too, with no password check at all.
      const locked = await login(user.email, PASSWORD).expect(429);
      expect((locked.body as { message: string }).message).toMatch(/too many/i);

      // ...but someone already signed in is not signed out by it.
      const audit = await prisma.auditLog.findMany({
        where: { actorId: user.id, action: { startsWith: 'security.' } },
      });
      expect(audit.some((entry) => entry.action === 'security.account_locked')).toBe(true);
      expect(audit.filter((entry) => entry.action === 'security.login_failed').length).toBe(14);
    }, 60_000);

    it('treats an address with no account exactly the same, so it reveals nothing', async () => {
      const ghost = EMAIL('nobody-here');

      for (let attempt = 1; attempt <= 15; attempt += 1) {
        await login(ghost, `wrong-password-${attempt}`).expect(401);
      }

      const locked = await login(ghost, PASSWORD).expect(429);
      expect((locked.body as { message: string }).message).toMatch(/too many/i);
    }, 60_000);

    it('does not lock someone who gets it right now and then', async () => {
      const user = await makeUser('careful');

      for (let round = 0; round < 3; round += 1) {
        for (let attempt = 0; attempt < 10; attempt += 1) {
          await login(user.email, 'not-it-at-all').expect(401);
        }
        // A correct sign-in wipes the count.
        await login(user.email, PASSWORD).expect(200);
      }
    }, 60_000);

    it('is lifted by resetting the password, which proves the mailbox is theirs', async () => {
      const user = await makeUser('recovering');
      for (let attempt = 0; attempt < 15; attempt += 1) {
        await login(user.email, 'not-it-at-all').expect(401);
      }
      await login(user.email, PASSWORD).expect(429);

      const { token, tokenHash } = passwords.createOpaqueToken();
      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 60_000) },
      });

      await request(app.getHttpServer())
        .post('/api/v1/auth/reset-password')
        .set('X-Forwarded-For', visitor())
        .send({ token, password: 'a-brand-new-passphrase' })
        .expect(200);

      await login(user.email, 'a-brand-new-passphrase').expect(200);
    }, 60_000);
  });

  // =========================================================================

  describe('password reset links', () => {
    it('work once, even when two requests use the same link at the same instant', async () => {
      const user = await makeUser('racer');
      const { token, tokenHash } = passwords.createOpaqueToken();
      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 60_000) },
      });

      const attempts = await Promise.all(
        ['first-new-passphrase-1', 'second-new-passphrase-2', 'third-new-passphrase-3'].map(
          (password) =>
            request(app.getHttpServer())
              .post('/api/v1/auth/reset-password')
              .set('X-Forwarded-For', visitor())
              .send({ token, password }),
        ),
      );

      expect(attempts.filter((response) => response.status === 200)).toHaveLength(1);
      expect(attempts.filter((response) => response.status === 401)).toHaveLength(2);
    }, 30_000);

    it('are not sent more than a few times an hour, however many ask', async () => {
      const user = await makeUser('flooded');

      // All at once, as an attacker would, so the count cannot be read and acted on
      // separately by each.
      await Promise.all(
        Array.from({ length: 8 }, () =>
          request(app.getHttpServer())
            .post('/api/v1/auth/forgot-password')
            .set('X-Forwarded-For', visitor())
            .send({ email: user.email })
            .expect(202),
        ),
      );

      // The work happens after the answer, so give it a moment to finish.
      let issued = 0;
      for (let wait = 0; wait < 40; wait += 1) {
        issued = await prisma.passwordResetToken.count({ where: { userId: user.id } });
        if (issued >= 3) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await new Promise((resolve) => setTimeout(resolve, 500));

      expect(await prisma.passwordResetToken.count({ where: { userId: user.id } })).toBe(3);
    }, 30_000);
  });

  // =========================================================================

  describe('staff access follows the database, not an old token', () => {
    it('ends the moment someone is removed from staff', async () => {
      const staff = await makeUser('demoted', UserRole.ADMIN);
      const cookie = await signInAs(staff.email);

      await request(app.getHttpServer())
        .get('/api/v1/admin/orders/counts')
        .set('Cookie', cookie)
        .set('X-Forwarded-For', visitor())
        .expect(200);

      // Same token, still unexpired, but the person is no longer an admin.
      await prisma.user.update({ where: { id: staff.id }, data: { role: UserRole.CUSTOMER } });

      await request(app.getHttpServer())
        .get('/api/v1/admin/orders/counts')
        .set('Cookie', cookie)
        .set('X-Forwarded-For', visitor())
        .expect(403);
    });

    it('ends the moment an account is switched off', async () => {
      const staff = await makeUser('switched-off', UserRole.ADMIN);
      const cookie = await signInAs(staff.email);

      await prisma.user.update({ where: { id: staff.id }, data: { isActive: false } });

      await request(app.getHttpServer())
        .get('/api/v1/admin/orders/counts')
        .set('Cookie', cookie)
        .set('X-Forwarded-For', visitor())
        .expect(403);
    });
  });

  // =========================================================================

  describe('forged and expired session tokens', () => {
    const asToken = (header: object, payload: object, signature = '') =>
      [header, payload]
        .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
        .join('.') + `.${signature}`;

    const claims = (role: UserRole) => ({
      sub: randomUUID(),
      email: EMAIL('forged'),
      role,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 600,
    });

    const callAdmin = (token: string) =>
      request(app.getHttpServer())
        .get('/api/v1/admin/orders/counts')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Forwarded-For', visitor());

    it('accepts a properly signed token, so the refusals below mean something', async () => {
      const staff = await makeUser('genuine', UserRole.ADMIN);
      const token = await jwt.signAsync(
        { sub: staff.id, email: staff.email, role: UserRole.ADMIN },
        { secret, expiresIn: 600 },
      );

      await callAdmin(token).expect(200);
    });

    it('refuses a token that claims to need no signature', async () => {
      await callAdmin(asToken({ alg: 'none', typ: 'JWT' }, claims(UserRole.ADMIN))).expect(401);
    });

    it('refuses a token signed with the wrong key', async () => {
      const forged = await jwt.signAsync(claims(UserRole.ADMIN), {
        secret: 'not-the-real-secret-at-all',
      });
      await callAdmin(forged).expect(401);
    });

    it('refuses a token signed with a different algorithm', async () => {
      const forged = await jwt.signAsync(claims(UserRole.ADMIN), {
        secret,
        algorithm: 'HS512',
      });
      await callAdmin(forged).expect(401);
    });

    it('refuses a token that has expired', async () => {
      const expired = await jwt.signAsync(
        { sub: randomUUID(), email: EMAIL('expired'), role: UserRole.ADMIN },
        { secret, expiresIn: -60 },
      );
      await callAdmin(expired).expect(401);
    });

    it('refuses a token that was altered after signing', async () => {
      const staff = await makeUser('tampered');
      const signed = await jwt.signAsync(
        { sub: staff.id, email: staff.email, role: UserRole.CUSTOMER },
        { secret, expiresIn: 600 },
      );
      const [header, , signature] = signed.split('.');
      const promoted = Buffer.from(
        JSON.stringify({
          sub: staff.id,
          email: staff.email,
          role: UserRole.ADMIN,
          exp: Math.floor(Date.now() / 1000) + 600,
        }),
      ).toString('base64url');

      await callAdmin(`${header}.${promoted}.${signature}`).expect(401);
    });
  });
});

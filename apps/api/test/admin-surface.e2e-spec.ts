import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, type TestingModule } from '@nestjs/testing';
import { UserRole } from '@caelens/database';
import cookieParser from 'cookie-parser';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { base32Decode, hotp, stepAt } from '../src/auth/mfa/totp';
import { PasswordService } from '../src/auth/password.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * The dashboard on its own hostname, with a second step to sign in.
 *
 * The first block checks that the two hostnames really are separate worlds: a
 * dashboard route that does not exist on the shop's side, sessions that are not
 * valid across the divide, and sign-in that works only on the right side. The
 * second walks through the authenticator step the way an administrator would,
 * and then the way an attacker would.
 */

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'a-long-enough-passphrase';
const ADMIN_HOST = 'control.test.local';
const SHOP_HOST = 'shop.test.local';
const ADMIN_ROUTE = '/api/v1/admin/orders/counts';

describe('Dashboard hostname and second step (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let passwords: PasswordService;
  let counter = 0;

  beforeAll(async () => {
    // Read when the configuration module is first imported, so set before it is.
    process.env.ADMIN_HOST = ADMIN_HOST;
    process.env.COOKIE_DOMAIN = 'test.local';
    process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    const { AppModule } = await import('../src/app.module');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    // Nginx passes the host the visitor used as X-Forwarded-Host.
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
  });

  afterAll(async () => {
    const mine = { endsWith: `-${RUN}@example.test` };
    await prisma.loginAttempt.deleteMany({ where: { email: mine } });
    await prisma.loginAttempt.deleteMany({ where: { email: { startsWith: 'mfa:' } } });
    await prisma.user.deleteMany({ where: { email: mine } });
    delete process.env.ADMIN_HOST;
    delete process.env.COOKIE_DOMAIN;
    delete process.env.MFA_ENCRYPTION_KEY;
    await app.close();
  });

  // --- helpers ----------------------------------------------------------------

  const visitor = () => {
    counter += 1;
    return `10.${Math.floor(counter / 250) % 250}.${counter % 250}.9`;
  };

  type Method = 'get' | 'post' | 'patch' | 'delete';
  const call = (method: Method, path: string, host: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('X-Forwarded-Host', host)
      .set('X-Forwarded-For', visitor());

  const post = (path: string, host: string, body: object = {}) =>
    call('post', path, host).send(body);

  async function makeUser(name: string, role: UserRole) {
    return prisma.user.create({
      data: {
        email: `${name}-${RUN}@example.test`,
        passwordHash: await passwords.hash(PASSWORD),
        role,
        firstName: name,
      },
    });
  }

  const login = (email: string, host: string, password = PASSWORD) =>
    post('/api/v1/auth/login', host, { email, password });

  const cookiesOf = (response: request.Response): string[] =>
    (response.headers['set-cookie'] as unknown as string[] | undefined) ?? [];

  const asCookieHeader = (response: request.Response) =>
    cookiesOf(response)
      .map((c) => c.split(';')[0])
      .join('; ');

  /** The code an authenticator app would show right now, for a secret. */
  const codeFor = (secret: string, stepOffset = 0) =>
    hotp(base32Decode(secret), stepAt(Date.now()) + stepOffset);

  /** Enrols a staff member and returns what they would hold afterwards. */
  async function enrol(name: string, role: UserRole = UserRole.ADMIN) {
    const user = await makeUser(name, role);
    const first = await login(user.email, ADMIN_HOST).expect(200);
    const mfaToken = (first.body as { mfaToken: string }).mfaToken;

    const setup = await post('/api/v1/auth/mfa/setup', ADMIN_HOST, { mfaToken }).expect(200);
    const { secret } = setup.body as { secret: string };

    const done = await post('/api/v1/auth/mfa/enable', ADMIN_HOST, {
      mfaToken,
      code: codeFor(secret),
    }).expect(200);

    return {
      user,
      secret,
      session: done,
      recoveryCodes: (done.body as { recoveryCodes: string[] }).recoveryCodes,
    };
  }

  // =========================================================================

  describe('two hostnames, two separate worlds', () => {
    it('answers dashboard routes with 404 on the shop side, whoever asks', async () => {
      const customer = await makeUser('shopper', UserRole.CUSTOMER);
      const signedIn = await login(customer.email, SHOP_HOST).expect(200);

      // A stranger, and a signed-in customer: the same plain 404, not 401 or 403.
      await call('get', ADMIN_ROUTE, SHOP_HOST).expect(404);
      await call('get', ADMIN_ROUTE, SHOP_HOST).set('Cookie', asCookieHeader(signedIn)).expect(404);
    });

    it('asks for a sign-in on the dashboard side', async () => {
      await call('get', ADMIN_ROUTE, ADMIN_HOST).expect(401);
    });

    it('does not let a customer sign in on the dashboard hostname', async () => {
      const customer = await makeUser('wrong-door', UserRole.CUSTOMER);

      const refused = await login(customer.email, ADMIN_HOST).expect(401);
      const wrongPassword = await login(customer.email, ADMIN_HOST, 'not-the-password').expect(401);

      // Exactly what a wrong password says: nothing about who has staff rights.
      expect(refused.body).toMatchObject({ message: 'Email or password is incorrect' });
      const withoutTime = (body: object) => ({ ...body, timestamp: undefined });
      expect(withoutTime(refused.body as object)).toEqual(
        withoutTime(wrongPassword.body as object),
      );
      expect(cookiesOf(refused)).toHaveLength(0);
    });

    it('does not let staff sign in on the shop side', async () => {
      const staff = await makeUser('wrong-door-staff', UserRole.ADMIN);

      const refused = await login(staff.email, SHOP_HOST).expect(401);
      expect(refused.body).toMatchObject({ message: 'Email or password is incorrect' });
      expect(cookiesOf(refused)).toHaveLength(0);
    });

    it('keeps customers signing in as before, with the shared cookie domain', async () => {
      const customer = await makeUser('normal', UserRole.CUSTOMER);
      const response = await login(customer.email, SHOP_HOST).expect(200);

      const access = cookiesOf(response).find((c) => c.startsWith('caelens_access='));
      expect(access).toBeDefined();
      expect(access).toMatch(/Domain=test\.local/i);
      expect(cookiesOf(response).some((c) => c.startsWith('caelens_admin_'))).toBe(false);
    });
  });

  // =========================================================================

  describe('setting up the authenticator (first sign-in)', () => {
    it('gives no session from a password alone, only a step to finish', async () => {
      const staff = await makeUser('first-time', UserRole.ADMIN);
      const response = await login(staff.email, ADMIN_HOST).expect(200);

      expect(response.body).toMatchObject({ mfaRequired: true, mode: 'enroll' });
      expect(cookiesOf(response)).toHaveLength(0);
      expect(JSON.stringify(response.body)).not.toMatch(/accessToken/);
    });

    it('enrols, signs in with host-only dashboard cookies, and shows recovery codes once', async () => {
      const { session, recoveryCodes, user } = await enrol('enrolled', UserRole.ADMIN);

      expect(recoveryCodes).toHaveLength(8);
      expect(new Set(recoveryCodes).size).toBe(8);
      expect(recoveryCodes[0]).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);

      const cookies = cookiesOf(session);
      const access = cookies.find((c) => c.startsWith('caelens_admin_access='));
      const refresh = cookies.find((c) => c.startsWith('caelens_admin_refresh='));
      expect(access).toBeDefined();
      expect(refresh).toBeDefined();
      // No Domain attribute: the browser keeps these to the dashboard hostname alone.
      expect(access).not.toMatch(/Domain=/i);
      expect(refresh).not.toMatch(/Domain=/i);
      expect(access).toMatch(/HttpOnly/i);
      expect(cookies.some((c) => c.startsWith('caelens_access='))).toBe(false);

      // It works on the dashboard side, and is simply not there on the shop side.
      await call('get', ADMIN_ROUTE, ADMIN_HOST).set('Cookie', asCookieHeader(session)).expect(200);
      await call('get', ADMIN_ROUTE, SHOP_HOST).set('Cookie', asCookieHeader(session)).expect(404);

      // Only the hash of each recovery code is stored, and the secret is encrypted.
      const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row.mfaSecretEnc).toMatch(/^v1\./);
      const stored = await prisma.mfaRecoveryCode.findMany({ where: { userId: user.id } });
      expect(stored).toHaveLength(8);
      for (const code of recoveryCodes) {
        expect(stored.some((s) => s.codeHash.includes(code.replace('-', '')))).toBe(false);
      }
    });

    it('stores the secret encrypted, never as the base32 text the app was given', async () => {
      const { secret, user } = await enrol('encrypted', UserRole.STAFF);
      const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });

      expect(row.mfaSecretEnc).not.toContain(secret);
      expect(row.mfaEnabledAt).not.toBeNull();
    });

    it('refuses to switch the authenticator on with a wrong code, and stays off', async () => {
      const staff = await makeUser('bad-first-code', UserRole.ADMIN);
      const first = await login(staff.email, ADMIN_HOST).expect(200);
      const { mfaToken } = first.body as { mfaToken: string };
      await post('/api/v1/auth/mfa/setup', ADMIN_HOST, { mfaToken }).expect(200);

      await post('/api/v1/auth/mfa/enable', ADMIN_HOST, { mfaToken, code: '000000' }).expect(401);

      const row = await prisma.user.findUniqueOrThrow({ where: { id: staff.id } });
      expect(row.mfaEnabledAt).toBeNull();
    });
  });

  // =========================================================================

  describe('the second step of a normal sign-in', () => {
    it('signs in with a correct code, and refuses the same code a second time', async () => {
      const { user, secret } = await enrol('replay');
      // Enrolment used the current code; start again as if time had moved on.
      await prisma.user.update({ where: { id: user.id }, data: { mfaLastStep: null } });

      const first = await login(user.email, ADMIN_HOST).expect(200);
      expect(first.body).toMatchObject({ mfaRequired: true, mode: 'verify' });
      const { mfaToken } = first.body as { mfaToken: string };
      const code = codeFor(secret);

      const done = await post('/api/v1/auth/mfa/verify', ADMIN_HOST, { mfaToken, code }).expect(
        200,
      );
      expect(cookiesOf(done).some((c) => c.startsWith('caelens_admin_access='))).toBe(true);

      // Someone who watched the code over a shoulder cannot use it again.
      const again = await login(user.email, ADMIN_HOST).expect(200);
      await post('/api/v1/auth/mfa/verify', ADMIN_HOST, {
        mfaToken: (again.body as { mfaToken: string }).mfaToken,
        code,
      }).expect(401);
    });

    it('works only once when two requests arrive together with the same code', async () => {
      const { user, secret } = await enrol('simultaneous');
      await prisma.user.update({ where: { id: user.id }, data: { mfaLastStep: null } });

      const tokens = await Promise.all(
        [1, 2, 3].map(async () => {
          const r = await login(user.email, ADMIN_HOST).expect(200);
          return (r.body as { mfaToken: string }).mfaToken;
        }),
      );
      const code = codeFor(secret);

      const answers = await Promise.all(
        tokens.map((mfaToken) => post('/api/v1/auth/mfa/verify', ADMIN_HOST, { mfaToken, code })),
      );

      expect(answers.filter((a) => a.status === 200)).toHaveLength(1);
      expect(answers.filter((a) => a.status === 401)).toHaveLength(2);
    });

    it('accepts each recovery code once', async () => {
      const { user, recoveryCodes } = await enrol('recovery');
      const attempt = async (code: string) => {
        const r = await login(user.email, ADMIN_HOST).expect(200);
        return post('/api/v1/auth/mfa/verify', ADMIN_HOST, {
          mfaToken: (r.body as { mfaToken: string }).mfaToken,
          code,
        });
      };

      await attempt(recoveryCodes[0]!).then((r) => expect(r.status).toBe(200));
      await attempt(recoveryCodes[0]!).then((r) => expect(r.status).toBe(401));
      // Typed in lower case, without the dash: still a different, unused code.
      await attempt(recoveryCodes[1]!.toLowerCase().replace('-', '')).then((r) =>
        expect(r.status).toBe(200),
      );
    });

    it('locks the second step after five wrong codes, even for the right one', async () => {
      const { user, secret } = await enrol('guesser');
      await prisma.user.update({ where: { id: user.id }, data: { mfaLastStep: null } });

      const r = await login(user.email, ADMIN_HOST).expect(200);
      const { mfaToken } = r.body as { mfaToken: string };

      for (let i = 0; i < 5; i += 1) {
        await post('/api/v1/auth/mfa/verify', ADMIN_HOST, { mfaToken, code: '000000' }).expect(401);
      }

      await post('/api/v1/auth/mfa/verify', ADMIN_HOST, { mfaToken, code: codeFor(secret) }).expect(
        429,
      );

      const audit = await prisma.auditLog.findMany({
        where: { actorId: user.id, action: { startsWith: 'security.mfa' } },
      });
      expect(audit.some((entry) => entry.action === 'security.mfa_locked')).toBe(true);
    });

    it('turns the second step away on the shop side even with a good challenge and code', async () => {
      const { user, secret } = await enrol('wrong-side');
      await prisma.user.update({ where: { id: user.id }, data: { mfaLastStep: null } });

      const r = await login(user.email, ADMIN_HOST).expect(200);
      const response = await post('/api/v1/auth/mfa/verify', SHOP_HOST, {
        mfaToken: (r.body as { mfaToken: string }).mfaToken,
        code: codeFor(secret),
      }).expect(401);

      expect(cookiesOf(response)).toHaveLength(0);
    });

    it('does not accept the challenge as a session, or as a refresh token', async () => {
      const staff = await makeUser('challenge-abuse', UserRole.ADMIN);
      const r = await login(staff.email, ADMIN_HOST).expect(200);
      const { mfaToken } = r.body as { mfaToken: string };

      await call('get', ADMIN_ROUTE, ADMIN_HOST)
        .set('Authorization', `Bearer ${mfaToken}`)
        .expect(401);

      // A 401, not a server error.
      await post('/api/v1/auth/refresh', ADMIN_HOST)
        .set('Cookie', `caelens_admin_refresh=${mfaToken}`)
        .expect(401);
    });

    it('does not accept an enrolment challenge where a code check is expected', async () => {
      const staff = await makeUser('wrong-purpose', UserRole.ADMIN);
      const r = await login(staff.email, ADMIN_HOST).expect(200);

      await post('/api/v1/auth/mfa/verify', ADMIN_HOST, {
        mfaToken: (r.body as { mfaToken: string }).mfaToken,
        code: '123456',
      }).expect(401);
    });

    it('never asks customers for a code', async () => {
      const customer = await makeUser('no-code', UserRole.CUSTOMER);
      const response = await login(customer.email, SHOP_HOST).expect(200);
      expect(response.body).not.toHaveProperty('mfaRequired');
    });
  });

  // =========================================================================

  describe('staff sessions are short', () => {
    it('lasts hours, not weeks, and is marked as a staff session', async () => {
      const { session, user } = await enrol('short-lived');
      void session;

      const rows = await prisma.refreshSession.findMany({ where: { userId: user.id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.admin).toBe(true);

      const hours = (rows[0]!.expiresAt.getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(1.5);
      expect(hours).toBeLessThanOrEqual(2.01);
    });

    it('cannot be kept alive past its fixed limit by refreshing it', async () => {
      const { session, user } = await enrol('too-long');

      // Pretend the sign-in was thirteen hours ago.
      await prisma.refreshSession.updateMany({
        where: { userId: user.id },
        data: { familyStartedAt: new Date(Date.now() - 13 * 3_600_000) },
      });

      await post('/api/v1/auth/refresh', ADMIN_HOST)
        .set('Cookie', asCookieHeader(session))
        .expect(401);
    });

    it('can be refreshed before that, and the new session keeps the same fixed limit', async () => {
      const { session, user } = await enrol('refreshable');
      const before = await prisma.refreshSession.findFirstOrThrow({ where: { userId: user.id } });

      const refreshed = await post('/api/v1/auth/refresh', ADMIN_HOST)
        .set('Cookie', asCookieHeader(session))
        .expect(200);
      expect(cookiesOf(refreshed).some((c) => c.startsWith('caelens_admin_access='))).toBe(true);

      const latest = await prisma.refreshSession.findMany({
        where: { userId: user.id, revokedAt: null },
      });
      expect(latest).toHaveLength(1);
      expect(latest[0]!.admin).toBe(true);
      expect(latest[0]!.familyStartedAt.getTime()).toBe(before.familyStartedAt.getTime());
    });

    it('is signed out by signing out', async () => {
      const { session } = await enrol('signs-out');

      const out = await post('/api/v1/auth/logout', ADMIN_HOST)
        .set('Cookie', asCookieHeader(session))
        .expect(204);
      // The dashboard's own cookies are cleared, with no domain.
      expect(cookiesOf(out).some((c) => c.startsWith('caelens_admin_access=;'))).toBe(true);

      await post('/api/v1/auth/refresh', ADMIN_HOST)
        .set('Cookie', asCookieHeader(session))
        .expect(401);
    });
  });

  // =========================================================================

  describe('sessions do not cross the divide', () => {
    it("does not accept a customer's cookie on the dashboard, or a dashboard cookie under the customer's name", async () => {
      const customer = await makeUser('crossing', UserRole.CUSTOMER);
      const shop = await login(customer.email, SHOP_HOST).expect(200);
      const customerCookie = asCookieHeader(shop);

      // A customer's session on the dashboard host: no dashboard session at all.
      await call('get', ADMIN_ROUTE, ADMIN_HOST).set('Cookie', customerCookie).expect(401);

      // A dashboard session renamed to look like a customer's: not read there.
      const { session } = await enrol('renamed');
      const renamed = asCookieHeader(session).replace(/caelens_admin_/g, 'caelens_');
      await call('get', ADMIN_ROUTE, ADMIN_HOST).set('Cookie', renamed).expect(401);
    });

    it('stops a removed administrator at once, on the dashboard side too', async () => {
      const { session, user } = await enrol('removed');
      await call('get', ADMIN_ROUTE, ADMIN_HOST).set('Cookie', asCookieHeader(session)).expect(200);

      await prisma.user.update({ where: { id: user.id }, data: { role: UserRole.CUSTOMER } });
      await call('get', ADMIN_ROUTE, ADMIN_HOST).set('Cookie', asCookieHeader(session)).expect(403);
    });
  });
  // =========================================================================

  describe('sensitive actions need a recent confirmation', () => {
    const EXPORT = '/api/v1/admin/newsletter/subscribers/export';
    const withoutPass = (header: string) =>
      header
        .split('; ')
        .filter((c) => !c.startsWith('caelens_admin_stepup='))
        .join('; ');

    it('lets a fresh sign-in straight through, with no second prompt', async () => {
      const { session } = await enrol('fresh');
      expect(cookiesOf(session).some((c) => c.startsWith('caelens_admin_stepup='))).toBe(true);
      await call('get', EXPORT, ADMIN_HOST).set('Cookie', asCookieHeader(session)).expect(200);
    });

    it('asks for confirmation when the pass is missing, and says so in a way the page can act on', async () => {
      const { session } = await enrol('no-pass');
      const refused = await call('get', EXPORT, ADMIN_HOST)
        .set('Cookie', withoutPass(asCookieHeader(session)))
        .expect(403);

      expect(refused.body).toMatchObject({ code: 'REAUTH_REQUIRED' });
      // Everything else on the dashboard carries on working.
      await call('get', ADMIN_ROUTE, ADMIN_HOST)
        .set('Cookie', withoutPass(asCookieHeader(session)))
        .expect(200);
    });

    it('protects every action that moves money or exports personal data', async () => {
      const { session } = await enrol('all-routes');
      const cookie = withoutPass(asCookieHeader(session));
      const id = randomUUID();
      const routes: Array<[Method, string]> = [
        ['post', `/api/v1/admin/payments/orders/${id}/refund`],
        ['post', '/api/v1/admin/fulfilment/settlements'],
        ['post', `/api/v1/admin/fulfilment/payables/${id}/hold`],
        ['post', `/api/v1/admin/fulfilment/payables/${id}/release`],
        ['patch', `/api/v1/admin/fulfilment/payables/${id}`],
        ['post', `/api/v1/admin/returns/${id}/resolve`],
        ['get', EXPORT],
        ['delete', `/api/v1/admin/newsletter/subscribers/${id}`],
      ];

      for (const [method, path] of routes) {
        const response = await call(method, path, ADMIN_HOST).set('Cookie', cookie).send({});
        expect({
          path,
          status: response.status,
          code: (response.body as { code?: string }).code,
        }).toEqual({
          path,
          status: 403,
          code: 'REAUTH_REQUIRED',
        });
      }
    });

    it('is satisfied by confirming the password and a fresh code, and not before', async () => {
      const { session, user, secret } = await enrol('confirms');
      const bare = withoutPass(asCookieHeader(session));
      const reauth = (body: object) =>
        call('post', '/api/v1/auth/reauth', ADMIN_HOST).set('Cookie', bare).send(body);

      // The wrong password, and the right one without the code, both fail.
      await reauth({ password: 'not-my-password' }).expect(401);
      await reauth({ password: PASSWORD }).expect(401);
      await call('get', EXPORT, ADMIN_HOST).set('Cookie', bare).expect(403);

      // The code from sign-in cannot be used again, so wait for a newer one.
      await prisma.user.update({ where: { id: user.id }, data: { mfaLastStep: null } });
      const confirmed = await reauth({ password: PASSWORD, code: codeFor(secret) }).expect(200);
      expect(confirmed.body).toMatchObject({ confirmedForSeconds: 600 });

      const pass = cookiesOf(confirmed).find((c) => c.startsWith('caelens_admin_stepup='));
      expect(pass).toBeDefined();
      expect(pass).toMatch(/HttpOnly/i);
      expect(pass).not.toMatch(/Domain=/i);

      await call('get', EXPORT, ADMIN_HOST)
        .set('Cookie', `${bare}; ${pass!.split(';')[0]}`)
        .expect(200);
    });

    it("does not accept an expired pass, someone else's, or a session standing in for one", async () => {
      const jwt = app.get(JwtService);
      const secretKey = app.get(ConfigService).getOrThrow<string>('JWT_REFRESH_SECRET');
      const { session, user } = await enrol('bad-passes');
      const bare = withoutPass(asCookieHeader(session));
      const use = (value: string) =>
        call('get', EXPORT, ADMIN_HOST).set('Cookie', `${bare}; caelens_admin_stepup=${value}`);

      const expired = await jwt.signAsync(
        { sub: user.id },
        { secret: secretKey, audience: 'caelens-stepup', expiresIn: -10 },
      );
      await use(expired).expect(403);

      const someoneElses = await jwt.signAsync(
        { sub: randomUUID() },
        { secret: secretKey, audience: 'caelens-stepup', expiresIn: 600 },
      );
      await use(someoneElses).expect(403);

      const wrongAudience = await jwt.signAsync(
        { sub: user.id },
        { secret: secretKey, audience: 'something-else', expiresIn: 600 },
      );
      await use(wrongAudience).expect(403);

      // The session itself is not a pass.
      const access = /caelens_admin_access=([^;]+)/.exec(bare)?.[1] ?? '';
      await use(access).expect(403);
    });

    it('is not a session either: a pass cannot sign anyone in', async () => {
      const { session } = await enrol('pass-not-session');
      const pass = /caelens_admin_stepup=([^;]+)/.exec(asCookieHeader(session))?.[1] ?? '';

      await call('get', ADMIN_ROUTE, ADMIN_HOST).set('Authorization', `Bearer ${pass}`).expect(401);
    });

    it('is cleared by signing out', async () => {
      const { session } = await enrol('pass-cleared');
      const out = await post('/api/v1/auth/logout', ADMIN_HOST)
        .set('Cookie', asCookieHeader(session))
        .expect(204);

      expect(cookiesOf(out).some((c) => c.startsWith('caelens_admin_stepup=;'))).toBe(true);
    });

    it('shares the sign-in lock, so a left-open screen cannot be used to guess the password', async () => {
      const { session, user } = await enrol('guessed-at');
      const bare = withoutPass(asCookieHeader(session));

      for (let i = 0; i < 15; i += 1) {
        await call('post', '/api/v1/auth/reauth', ADMIN_HOST)
          .set('Cookie', bare)
          .send({ password: `wrong-guess-${i}` })
          .expect(401);
      }
      // Locked now: even the right password is refused.
      await call('post', '/api/v1/auth/reauth', ADMIN_HOST)
        .set('Cookie', bare)
        .send({ password: PASSWORD })
        .expect(429);

      expect(user.email).toContain('guessed-at');
    }, 60_000);
  });
  // =========================================================================

  describe('seeing and ending sessions', () => {
    interface Row {
      id: string;
      current: boolean;
      ipAddress: string | null;
    }

    /** Signs the same account in a second time, as another device would. */
    async function secondDevice(email: string, secret: string, userId: string) {
      await prisma.user.update({ where: { id: userId }, data: { mfaLastStep: null } });
      const first = await login(email, ADMIN_HOST).expect(200);
      return post('/api/v1/auth/mfa/verify', ADMIN_HOST, {
        mfaToken: (first.body as { mfaToken: string }).mfaToken,
        code: codeFor(secret),
      }).expect(200);
    }

    const sessionsOf = async (session: request.Response) =>
      (
        await call('get', '/api/v1/auth/sessions', ADMIN_HOST)
          .set('Cookie', asCookieHeader(session))
          .expect(200)
      ).body as Row[];

    it('lists each device once, and says which one is this one', async () => {
      const { session, user, secret } = await enrol('two-devices');
      await secondDevice(user.email, secret, user.id);

      const rows = await sessionsOf(session);
      expect(rows).toHaveLength(2);
      expect(rows.filter((row) => row.current)).toHaveLength(1);
      expect(JSON.stringify(rows)).not.toMatch(/tokenHash|token_hash/);
    });

    it('signs out every other device and leaves this one', async () => {
      const { session, user, secret } = await enrol('sign-out-others');
      const other = await secondDevice(user.email, secret, user.id);

      const done = await call('post', '/api/v1/auth/sessions/revoke-others', ADMIN_HOST)
        .set('Cookie', asCookieHeader(session))
        .expect(200);
      expect(done.body).toEqual({ signedOut: 1 });

      // The other device cannot refresh any more; this one carries on.
      await post('/api/v1/auth/refresh', ADMIN_HOST)
        .set('Cookie', asCookieHeader(other))
        .expect(401);
      expect(await sessionsOf(session)).toHaveLength(1);

      const audit = await prisma.auditLog.findMany({
        where: { actorId: user.id, action: 'auth.other_sessions_revoked' },
      });
      expect(audit).toHaveLength(1);
    });

    it('signs out one device by name', async () => {
      const { session, user, secret } = await enrol('one-device');
      await secondDevice(user.email, secret, user.id);

      const other = (await sessionsOf(session)).find((row) => !row.current)!;
      await call('delete', `/api/v1/auth/sessions/${other.id}`, ADMIN_HOST)
        .set('Cookie', asCookieHeader(session))
        .expect(204);

      expect(await sessionsOf(session)).toHaveLength(1);
    });

    it("will not show or end somebody else's sessions", async () => {
      const mine = await enrol('mine');
      const theirs = await enrol('theirs');
      const theirRow = (await sessionsOf(theirs.session))[0]!;

      expect((await sessionsOf(mine.session)).some((row) => row.id === theirRow.id)).toBe(false);

      // Not found, exactly as an id that does not exist: it does not confirm the id is real.
      const wrong = await call('delete', `/api/v1/auth/sessions/${theirRow.id}`, ADMIN_HOST)
        .set('Cookie', asCookieHeader(mine.session))
        .expect(404);
      const nonsense = await call('delete', `/api/v1/auth/sessions/${randomUUID()}`, ADMIN_HOST)
        .set('Cookie', asCookieHeader(mine.session))
        .expect(404);
      expect((wrong.body as { message: string }).message).toBe(
        (nonsense.body as { message: string }).message,
      );

      // And theirs is untouched.
      expect(await sessionsOf(theirs.session)).toHaveLength(1);
      await call('delete', '/api/v1/auth/sessions/not-an-id', ADMIN_HOST)
        .set('Cookie', asCookieHeader(mine.session))
        .expect(400);
    });

    it('asks a stranger to sign in first', async () => {
      await call('get', '/api/v1/auth/sessions', ADMIN_HOST).expect(401);
      await call('post', '/api/v1/auth/sessions/revoke-others', ADMIN_HOST).expect(401);
    });

    it('works the same for a customer, on their own sessions', async () => {
      const customer = await makeUser('own-sessions', UserRole.CUSTOMER);
      const signedIn = await login(customer.email, SHOP_HOST).expect(200);

      const rows = (
        await call('get', '/api/v1/auth/sessions', SHOP_HOST)
          .set('Cookie', asCookieHeader(signedIn))
          .expect(200)
      ).body as Row[];
      expect(rows).toHaveLength(1);
      expect(rows[0]!.current).toBe(true);
    });
  });
});

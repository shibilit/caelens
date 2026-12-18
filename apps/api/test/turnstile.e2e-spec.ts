import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { UserRole } from '@caelens/database';
import cookieParser from 'cookie-parser';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { PasswordService } from '../src/auth/password.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * The "are you a person" check on sign-up, password reset, and sign-in once it
 * has started failing.
 *
 * Cloudflare is replaced by a small stand-in on this machine, so the tests do not
 * depend on the internet: it accepts the token `good-token`, refuses everything
 * else, and breaks on `boom`, like an outage. It also remembers what it was asked,
 * which shows the secret and the visitor's address really are sent.
 */

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'a-long-enough-passphrase';
const SECRET = 'stub-turnstile-secret';

describe('Turnstile (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let passwords: PasswordService;
  let stub: Server;
  let counter = 0;
  const asked: Array<Record<string, string>> = [];

  beforeAll(async () => {
    stub = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        const form = Object.fromEntries(new URLSearchParams(body));
        asked.push(form);

        if (form.response === 'boom') {
          res.writeHead(500).end();
          return;
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ success: form.response === 'good-token' }));
      });
    });
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve));

    process.env.TURNSTILE_SECRET_KEY = SECRET;
    process.env.TURNSTILE_VERIFY_URL = `http://127.0.0.1:${(stub.address() as AddressInfo).port}/siteverify`;
    const { AppModule } = await import('../src/app.module');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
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
    await prisma.loginAttempt.deleteMany({
      where: { email: { endsWith: `-${RUN}@example.test` } },
    });
    await prisma.user.deleteMany({ where: { email: { endsWith: `-${RUN}@example.test` } } });
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_VERIFY_URL;
    await app.close();
    await new Promise<void>((resolve) => stub.close(() => resolve()));
  });

  const visitor = () => {
    counter += 1;
    return `10.7.${Math.floor(counter / 250) % 250}.${counter % 250}`;
  };
  const post = (path: string, body: object) =>
    request(app.getHttpServer())
      .post(`/api/v1${path}`)
      .set('X-Forwarded-For', visitor())
      .send(body);
  const email = (name: string) => `${name}-${RUN}@example.test`;
  const codeOf = (response: request.Response) => (response.body as { code?: string }).code;

  async function makeUser(name: string) {
    return prisma.user.create({
      data: {
        email: email(name),
        passwordHash: await passwords.hash(PASSWORD),
        role: UserRole.CUSTOMER,
      },
    });
  }

  // =========================================================================

  describe('registration', () => {
    it('asks for the check, and creates nothing without it', async () => {
      const response = await post('/auth/register', {
        email: email('no-token'),
        password: PASSWORD,
      }).expect(403);

      expect(codeOf(response)).toBe('CAPTCHA_REQUIRED');
      expect(await prisma.user.count({ where: { email: email('no-token') } })).toBe(0);
    });

    it('refuses a token Cloudflare does not accept', async () => {
      const response = await post('/auth/register', {
        email: email('bad-token'),
        password: PASSWORD,
        captchaToken: 'made-up',
      }).expect(403);

      expect(codeOf(response)).toBe('CAPTCHA_FAILED');
      expect(await prisma.user.count({ where: { email: email('bad-token') } })).toBe(0);
    });

    it('registers with a genuine token, and asks Cloudflare properly', async () => {
      asked.length = 0;
      await post('/auth/register', {
        email: email('good-token'),
        password: PASSWORD,
        captchaToken: 'good-token',
      }).expect(201);

      expect(asked).toHaveLength(1);
      // The secret travels from here to Cloudflare, never to the browser.
      expect(asked[0]).toMatchObject({ secret: SECRET, response: 'good-token' });
      expect(asked[0]!.remoteip).toMatch(/^10\.7\./);
    });

    it('refuses everyone while Cloudflare is unreachable, instead of waving them through', async () => {
      const response = await post('/auth/register', {
        email: email('outage'),
        password: PASSWORD,
        captchaToken: 'boom',
      }).expect(403);

      expect(codeOf(response)).toBe('CAPTCHA_FAILED');
    });

    it('does not accept an absurdly long token', async () => {
      await post('/auth/register', {
        email: email('long'),
        password: PASSWORD,
        captchaToken: 'x'.repeat(5000),
      }).expect(400);
    });
  });

  // =========================================================================

  describe('password reset', () => {
    it('asks for the check before looking at the address at all', async () => {
      const known = await makeUser('reset-known');

      const without = await post('/auth/forgot-password', { email: known.email }).expect(403);
      expect(codeOf(without)).toBe('CAPTCHA_REQUIRED');
    });

    it('answers a known and an unknown address identically once the check passes', async () => {
      const known = await makeUser('reset-pass');

      const a = await post('/auth/forgot-password', {
        email: known.email,
        captchaToken: 'good-token',
      }).expect(202);
      const b = await post('/auth/forgot-password', {
        email: email('nobody-at-all'),
        captchaToken: 'good-token',
      }).expect(202);

      expect(a.body).toEqual(b.body);
    });
  });

  // =========================================================================

  describe('sign-in', () => {
    const attempt = (who: string, password: string, captchaToken?: string) =>
      post('/auth/login', {
        email: email(who),
        password,
        ...(captchaToken ? { captchaToken } : {}),
      });

    it('does not ask a person who is getting it right', async () => {
      await makeUser('easy');
      await attempt('easy', PASSWORD).expect(200);
    });

    it('asks only after three wrong passwords, then lets a person through with a genuine token', async () => {
      await makeUser('forgetful');

      for (let i = 0; i < 3; i += 1) await attempt('forgetful', `wrong-${i}`).expect(401);

      // Even the right password needs the check now.
      const blocked = await attempt('forgetful', PASSWORD).expect(403);
      expect(codeOf(blocked)).toBe('CAPTCHA_REQUIRED');

      const bad = await attempt('forgetful', PASSWORD, 'made-up').expect(403);
      expect(codeOf(bad)).toBe('CAPTCHA_FAILED');

      await attempt('forgetful', PASSWORD, 'good-token').expect(200);
    });

    it('treats an address with no account exactly the same, so it reveals nothing', async () => {
      for (let i = 0; i < 3; i += 1) await attempt('ghost', `wrong-${i}`).expect(401);

      const blocked = await attempt('ghost', PASSWORD).expect(403);
      expect(codeOf(blocked)).toBe('CAPTCHA_REQUIRED');
    });

    it('does not let a good token skip the password', async () => {
      await makeUser('still-needs-password');
      for (let i = 0; i < 3; i += 1)
        await attempt('still-needs-password', `wrong-${i}`).expect(401);

      await attempt('still-needs-password', 'wrong-again', 'good-token').expect(401);
    });
  });
});

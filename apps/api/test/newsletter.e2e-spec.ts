import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { UserRole } from '@caelens/database';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * The newsletter's double opt-in, unsubscribing and the staff list, against a
 * real database. The confirmation link is read out of the email the API
 * "sends": only its hash is stored, so that is the one place a test can get it.
 */

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'a-long-enough-passphrase';
const DOMAIN = `-${RUN}@example.test`;

const bodyOf = <T>(response: { body: unknown }) => response.body as T;

describe('Newsletter (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let send: jest.SpyInstance;
  let admin = '';
  let customer = '';

  const address = (name: string) => `${name}${DOMAIN}`;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module');

    // Several sign-ups from one address; the rate limit is tested by its own
    // numbers elsewhere, not by exhausting it here.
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
    send = jest.spyOn(app.get(MailService), 'send');

    customer = await registerAndSignIn(address('customer'));
    await registerAndSignIn(address('admin'));
    await prisma.user.update({
      where: { email: address('admin') },
      data: { role: UserRole.ADMIN },
    });
    admin = await signIn(address('admin'));
  });

  afterAll(async () => {
    await prisma.newsletterSubscriber.deleteMany({ where: { email: { endsWith: DOMAIN } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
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

  const subscribe = (email: string) =>
    request(app.getHttpServer()).post('/api/v1/newsletter/subscribe').send({ email });

  const confirm = (token: string) =>
    request(app.getHttpServer()).post('/api/v1/newsletter/confirm').send({ token });

  const unsubscribe = (token: string) =>
    request(app.getHttpServer()).post('/api/v1/newsletter/unsubscribe').send({ token });

  const row = (email: string) =>
    prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } });

  /** Messages sent to one address since the last reset. */
  const mailTo = (email: string) =>
    (send.mock.calls as Array<[{ to: string; text: string }]>)
      .map((call) => call[0])
      .filter((mail) => mail.to === email);

  /** The token in the confirmation link of the latest message to an address. */
  function tokenFrom(email: string): string {
    const mails = mailTo(email);
    const match = /token=([^\s&]+)/.exec(mails[mails.length - 1]?.text ?? '');
    if (!match?.[1]) throw new Error(`No confirmation link was sent to ${email}`);
    return decodeURIComponent(match[1]);
  }

  beforeEach(() => send.mockClear());

  // =========================================================================

  describe('double opt-in', () => {
    it('mails a link, stores only its hash, and subscribes nobody until it is followed', async () => {
      const email = address('opt');
      const response = await subscribe(email).expect(202);
      expect(bodyOf<{ message: string }>(response).message).toMatch(/check your inbox/i);

      expect(mailTo(email)).toHaveLength(1);
      const token = tokenFrom(email);

      const stored = await row(email);
      expect(stored.status).toBe('PENDING');
      expect(stored.confirmedAt).toBeNull();
      expect(stored.confirmTokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(stored)).not.toContain(token);

      await confirm(token).expect(200);

      const confirmed = await row(email);
      expect(confirmed.status).toBe('CONFIRMED');
      expect(confirmed.confirmedAt).not.toBeNull();
      // The link is spent: it is no longer stored.
      expect(confirmed.confirmTokenHash).toBeNull();

      // It works once.
      await confirm(token).expect(400);
    });

    it('refuses a made-up or expired link', async () => {
      await confirm('not-a-real-token-at-all').expect(400);

      const email = address('late');
      await subscribe(email).expect(202);
      const token = tokenFrom(email);
      await prisma.newsletterSubscriber.update({
        where: { email },
        data: { confirmTokenExpiresAt: new Date(Date.now() - 1000) },
      });

      await confirm(token).expect(400);
      expect((await row(email)).status).toBe('PENDING');
    });

    it('does not mail the same address again within ten minutes, then replaces the link', async () => {
      const email = address('again');
      await subscribe(email).expect(202);
      const first = tokenFrom(email);

      // Same answer, no second email.
      await subscribe(email).expect(202);
      expect(mailTo(email)).toHaveLength(1);

      await prisma.newsletterSubscriber.update({
        where: { email },
        data: { confirmationSentAt: new Date(Date.now() - 11 * 60_000) },
      });
      await subscribe(email).expect(202);
      expect(mailTo(email)).toHaveLength(2);

      // The newest link works and the older one no longer does.
      const second = tokenFrom(email);
      expect(second).not.toBe(first);
      await confirm(first).expect(400);
      await confirm(second).expect(200);
    });

    it('answers a confirmed address the same way and sends it nothing', async () => {
      const email = address('already');
      await subscribe(email).expect(202);
      await confirm(tokenFrom(email)).expect(200);
      send.mockClear();

      const response = await subscribe(email).expect(202);
      expect(bodyOf<{ message: string }>(response).message).toMatch(/check your inbox/i);
      expect(mailTo(email)).toHaveLength(0);
      expect((await row(email)).status).toBe('CONFIRMED');
    });

    it('treats the same address in any case as one subscriber', async () => {
      const email = address('mixed');
      await subscribe(email.toUpperCase()).expect(202);
      await subscribe(email).expect(202);

      const rows = await prisma.newsletterSubscriber.findMany({ where: { email } });
      expect(rows).toHaveLength(1);
    });

    it('refuses something that is not an email address', async () => {
      await subscribe('not-an-email').expect(400);
      await request(app.getHttpServer())
        .post('/api/v1/newsletter/subscribe')
        .send({ email: address('x'), status: 'CONFIRMED' })
        .expect(400);
    });
  });

  describe('unsubscribing', () => {
    it('leaves the list with the link’s token, safely repeated, and has to reconfirm to return', async () => {
      const email = address('leaver');
      await subscribe(email).expect(202);
      await confirm(tokenFrom(email)).expect(200);

      const { unsubscribeToken } = await row(email);
      await unsubscribe(unsubscribeToken).expect(200);
      await unsubscribe(unsubscribeToken).expect(200);

      const left = await row(email);
      expect(left.status).toBe('UNSUBSCRIBED');
      expect(left.unsubscribedAt).not.toBeNull();

      await unsubscribe('not-a-real-token-at-all').expect(400);

      // Coming back is a new request, confirmed afresh.
      send.mockClear();
      await subscribe(email).expect(202);
      expect(mailTo(email)).toHaveLength(1);
      const back = await row(email);
      expect(back.status).toBe('PENDING');
      expect(back.confirmedAt).toBeNull();
      expect(back.unsubscribeToken).toBe(unsubscribeToken);
    });

    it('cannot be used with a confirmation link', async () => {
      const email = address('mixup');
      await subscribe(email).expect(202);
      await unsubscribe(tokenFrom(email)).expect(400);
    });
  });

  describe('the staff list', () => {
    it('is for staff only', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/newsletter/subscribers').expect(401);
      await request(app.getHttpServer())
        .get('/api/v1/admin/newsletter/subscribers')
        .set('Cookie', customer)
        .expect(403);
      await request(app.getHttpServer())
        .get('/api/v1/admin/newsletter/subscribers/export')
        .set('Cookie', customer)
        .expect(403);
    });

    it('lists, searches and counts by status', async () => {
      const email = address('listed');
      await subscribe(email).expect(202);

      const response = await request(app.getHttpServer())
        .get('/api/v1/admin/newsletter/subscribers')
        .query({ q: `listed${RUN.slice(0, 4)}`.slice(0, 6) })
        .set('Cookie', admin)
        .expect(200);
      const body = bodyOf<{
        items: Array<{ email: string; status: string }>;
        counts: { confirmed: number; pending: number; unsubscribed: number };
        meta: { totalItems: number };
      }>(response);

      expect(body.items.map((item) => item.email)).toContain(email);
      expect(body.counts.pending).toBeGreaterThanOrEqual(1);

      const pending = await request(app.getHttpServer())
        .get('/api/v1/admin/newsletter/subscribers')
        .query({ status: 'UNSUBSCRIBED', q: DOMAIN })
        .set('Cookie', admin)
        .expect(200);
      expect(
        bodyOf<{ items: Array<{ status: string }> }>(pending).items.every(
          (item) => item.status === 'UNSUBSCRIBED',
        ),
      ).toBe(true);
    });

    it('exports only confirmed addresses, each with its own unsubscribe link, defanged for a spreadsheet', async () => {
      const confirmed = address('exported');
      const waiting = address('waiting');
      const formula = `=cmd${DOMAIN}`;

      await subscribe(confirmed).expect(202);
      await confirm(tokenFrom(confirmed)).expect(200);
      await subscribe(waiting).expect(202);
      await subscribe(formula).expect(202);
      await confirm(tokenFrom(formula)).expect(200);

      const response = await request(app.getHttpServer())
        .get('/api/v1/admin/newsletter/subscribers/export')
        .set('Cookie', admin)
        .expect(200);

      expect(response.headers['content-type']).toMatch(/text\/csv/);
      expect(response.headers['content-disposition']).toMatch(/attachment/);
      const csv = response.text;
      const { unsubscribeToken } = await row(confirmed);

      expect(csv.split('\r\n')[0]).toBe('email,confirmed_at,source,unsubscribe_url');
      expect(csv).toContain(`"${confirmed}"`);
      expect(csv).toContain(
        `/newsletter/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`,
      );
      expect(csv).not.toContain(waiting);
      // A leading `=` would run as a formula in Excel.
      expect(csv).toContain(`"'${formula}"`);
      expect(csv).not.toContain(`"${formula}"`);
    });

    it('erases a subscriber without copying the address into the audit log', async () => {
      const email = address('forgotten');
      await subscribe(email).expect(202);
      const { id } = await row(email);

      await request(app.getHttpServer())
        .delete(`/api/v1/admin/newsletter/subscribers/${id}`)
        .set('Cookie', customer)
        .expect(403);
      await request(app.getHttpServer())
        .delete(`/api/v1/admin/newsletter/subscribers/${id}`)
        .set('Cookie', admin)
        .expect(204);

      expect(await prisma.newsletterSubscriber.findUnique({ where: { id } })).toBeNull();
      await request(app.getHttpServer())
        .delete(`/api/v1/admin/newsletter/subscribers/${id}`)
        .set('Cookie', admin)
        .expect(404);

      const logs = await prisma.auditLog.findMany({
        where: { entityType: 'newsletter_subscriber', entityId: id },
      });
      expect(logs.map((log) => log.action)).toEqual(
        expect.arrayContaining(['newsletter.subscribe_requested', 'newsletter.subscriber_deleted']),
      );
      expect(JSON.stringify(logs)).not.toContain(email);
    });
  });
});

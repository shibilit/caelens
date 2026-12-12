import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { UserRole } from '@caelens/database';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { MailService, type OutgoingMail } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Newsletter campaigns, against a real database. Sending happens after the
 * request, so the tests wait for the campaign to report itself sent.
 *
 * The database may hold other confirmed subscribers, so assertions are about
 * the addresses this run made.
 */

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'a-long-enough-passphrase';
const DOMAIN = `-${RUN}@example.test`;

interface Campaign {
  id: string;
  status: string;
  sentAt: string | null;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
}

const bodyOf = <T>(response: { body: unknown }) => response.body as T;

describe('Newsletter campaigns (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let send: jest.SpyInstance<Promise<boolean>, [OutgoingMail]>;

  const address = (name: string) => `${name}${DOMAIN}`;
  let admin = '';
  let helper = '';
  let customer = '';

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module');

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
    // Nothing leaves, whatever transport this machine is configured with.
    send = jest.spyOn(app.get(MailService), 'send').mockResolvedValue(true);

    admin = await staff('admin', UserRole.ADMIN);
    helper = await staff('helper', UserRole.STAFF);
    customer = await register(address('customer'));

    for (const name of ['reader', 'second', 'left', 'unconfirmed']) {
      await prisma.newsletterSubscriber.create({
        data: {
          email: address(name),
          status: name === 'unconfirmed' ? 'PENDING' : 'CONFIRMED',
          confirmedAt: name === 'unconfirmed' ? null : new Date(),
          unsubscribeToken: `token-${name}-${RUN}`,
        },
      });
    }
  });

  afterAll(async () => {
    await prisma.newsletterCampaign.deleteMany({ where: { subject: { contains: RUN } } });
    await prisma.newsletterSubscriber.deleteMany({ where: { email: { endsWith: DOMAIN } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: DOMAIN } } });
    await app.close();
  });

  // -------------------------------------------------------------------------

  async function register(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, firstName: 'Test' })
      .expect(201);
    return cookies(response.headers['set-cookie']);
  }

  const login = (email: string, password = PASSWORD) =>
    request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password });

  function cookies(header: unknown): string {
    const list = (Array.isArray(header) ? header : [header]) as string[];
    return list.map((value) => value.split(';')[0]).join('; ');
  }

  async function staff(name: string, role: UserRole): Promise<string> {
    await register(address(name));
    await prisma.user.update({ where: { email: address(name) }, data: { role } });
    const response = await login(address(name)).expect(200);
    return cookies(response.headers['set-cookie']);
  }

  const BASE = '/api/v1/admin/newsletter/campaigns';

  const create = (cookie: string, subject: string, body = 'Hello.') =>
    request(app.getHttpServer()).post(BASE).set('Cookie', cookie).send({ subject, body });

  const post = (cookie: string, path: string) =>
    request(app.getHttpServer()).post(`${BASE}/${path}`).set('Cookie', cookie);

  const mailsTo = (to: string) => send.mock.calls.map((call) => call[0]).filter((m) => m.to === to);

  async function whenSent(id: string): Promise<Campaign> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const response = await request(app.getHttpServer())
        .get(BASE)
        .set('Cookie', admin)
        .expect(200);
      const found = bodyOf<{ items: Campaign[] }>(response).items.find((item) => item.id === id);
      if (found?.status === 'SENT') return found;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('The campaign never finished sending');
  }

  it('keeps drafts to staff, and sending to administrators', async () => {
    await request(app.getHttpServer()).get(BASE).expect(401);
    await create(customer, `No ${RUN}`).expect(403);

    const draft = bodyOf<Campaign>(await create(helper, `Draft ${RUN}`).expect(201));
    expect(draft).toMatchObject({ status: 'DRAFT', recipientCount: 0 });

    await post(helper, `${draft.id}/send`).expect(403);
    await create(helper, '').expect(400);
    await create(helper, `Two\nlines ${RUN}`).expect(400);

    await request(app.getHttpServer())
      .patch(`${BASE}/${draft.id}`)
      .set('Cookie', helper)
      .send({ subject: `Edited ${RUN}`, body: 'Better.' })
      .expect(200);
    await request(app.getHttpServer())
      .delete(`${BASE}/${draft.id}`)
      .set('Cookie', helper)
      .expect(204);
  });

  it('emails a test to the writer only', async () => {
    const draft = bodyOf<Campaign>(await create(admin, `Proof ${RUN}`).expect(201));
    send.mockClear();

    await post(admin, `${draft.id}/test`).expect(204);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toMatchObject({
      to: address('admin'),
      subject: `[Test] Proof ${RUN}`,
    });
  });

  it('mails each confirmed subscriber once, with their own way out', async () => {
    const body = 'New in: https://caelens.com/shop.\n\n<script>alert(1)</script>';
    const draft = bodyOf<Campaign>(await create(admin, `Launch ${RUN}`, body).expect(201));
    send.mockClear();

    // Two presses, one send.
    const [first, second] = await Promise.all([
      post(admin, `${draft.id}/send`),
      post(admin, `${draft.id}/send`),
    ]);
    expect([first.status, second.status].sort()).toEqual([202, 409]);

    const sent = await whenSent(draft.id);
    expect(sent.sentAt).not.toBeNull();
    expect(sent.sentCount).toBeGreaterThanOrEqual(3);

    expect(mailsTo(address('reader'))).toHaveLength(1);
    expect(mailsTo(address('second'))).toHaveLength(1);
    expect(mailsTo(address('unconfirmed'))).toHaveLength(0);

    const mail = mailsTo(address('reader'))[0]!;
    expect(mail.text).toContain(`/newsletter/unsubscribe?token=token-reader-${RUN}`);
    expect(mail.headers?.['List-Unsubscribe']).toContain(`token-reader-${RUN}`);
    expect(mail.html).toContain('<a href="https://caelens.com/shop"');
    expect(mail.html).not.toContain('<script>');

    // What has been sent is kept as it was.
    await request(app.getHttpServer())
      .patch(`${BASE}/${draft.id}`)
      .set('Cookie', admin)
      .send({ subject: `Changed ${RUN}`, body: 'No.' })
      .expect(409);
    await request(app.getHttpServer())
      .delete(`${BASE}/${draft.id}`)
      .set('Cookie', admin)
      .expect(409);
  });

  it('records a failure and retries only that one', async () => {
    const draft = bodyOf<Campaign>(await create(admin, `Flaky ${RUN}`).expect(201));
    send.mockClear();
    send.mockImplementation((mail) => Promise.resolve(mail.to !== address('second')));

    await post(admin, `${draft.id}/send`).expect(202);
    expect((await whenSent(draft.id)).failedCount).toBe(1);

    send.mockClear();
    send.mockResolvedValue(true);
    await post(admin, `${draft.id}/retry`).expect(202);
    expect((await whenSent(draft.id)).failedCount).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0].to).toBe(address('second'));
  });

  it('lets a mail program unsubscribe in one press, and then leaves them out', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/newsletter/one-click?token=token-left-${RUN}`)
      .type('form')
      .send('List-Unsubscribe=One-Click')
      .expect(200);

    const draft = bodyOf<Campaign>(await create(admin, `After ${RUN}`).expect(201));
    send.mockClear();
    await post(admin, `${draft.id}/send`).expect(202);
    await whenSent(draft.id);

    expect(mailsTo(address('left'))).toHaveLength(0);
    expect(mailsTo(address('reader'))).toHaveLength(1);
  });
});

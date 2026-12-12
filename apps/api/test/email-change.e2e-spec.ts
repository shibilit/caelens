import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { MailService, type OutgoingMail } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * Changing the sign-in email, against a real database. The link is read out of
 * the email the API "sends": only its hash is stored.
 */

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'a-long-enough-passphrase';
const DOMAIN = `-${RUN}@example.test`;

describe('Changing your email (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let send: jest.SpyInstance<Promise<boolean>, [OutgoingMail]>;

  const address = (name: string) => `${name}${DOMAIN}`;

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
  });

  afterAll(async () => {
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

  const requestChange = (cookie: string, newEmail: string, currentPassword = PASSWORD) =>
    request(app.getHttpServer())
      .post('/api/v1/auth/change-email')
      .set('Cookie', cookie)
      .send({ newEmail, currentPassword });

  const confirmEmail = (token: string) =>
    request(app.getHttpServer()).post('/api/v1/auth/confirm-email').send({ token });

  const mailsTo = (to: string) => send.mock.calls.map((call) => call[0]).filter((m) => m.to === to);

  function tokenSentTo(to: string): string {
    const match = /token=([\w%-]+)/.exec(mailsTo(to).at(-1)?.text ?? '');
    if (!match) throw new Error(`No link was sent to ${to}`);
    return decodeURIComponent(match[1]!);
  }

  it('changes nothing until the new address follows the link', async () => {
    const cookie = await register(address('before'));
    await requestChange(cookie, address('after')).expect(202);

    // The old address is warned, without being told the whole new one.
    const warning = mailsTo(address('before')).at(-1)!;
    expect(warning.subject).toContain('was requested');
    expect(warning.text).not.toContain(address('after'));

    await login(address('before')).expect(200);
    await login(address('after')).expect(401);

    const token = tokenSentTo(address('after'));
    await confirmEmail(token).expect(200);

    await login(address('after')).expect(200);
    await login(address('before')).expect(401);
    expect(mailsTo(address('before')).at(-1)!.subject).toContain('was changed');

    // Once only.
    await confirmEmail(token).expect(400);

    // Every session from before is gone.
    const user = await prisma.user.findUniqueOrThrow({ where: { email: address('after') } });
    expect(user.emailVerifiedAt).not.toBeNull();
    const audit = await prisma.auditLog.findMany({ where: { actorId: user.id } });
    expect(audit.map((entry) => entry.action)).toContain('auth.email_changed');
    expect(JSON.stringify(audit.map((entry) => entry.metadata))).not.toContain(DOMAIN);
  });

  it('refuses a wrong password, the same address and a taken one', async () => {
    const cookie = await register(address('owner'));
    await register(address('someone-else'));

    await requestChange(cookie, address('new'), 'not-the-password').expect(400);
    await requestChange(cookie, address('owner').toUpperCase()).expect(400);
    await requestChange(cookie, address('someone-else')).expect(409);
    await requestChange(cookie, 'not-an-address').expect(400);
    await request(app.getHttpServer())
      .post('/api/v1/auth/change-email')
      .send({ newEmail: address('new'), currentPassword: PASSWORD })
      .expect(401);
  });

  it('keeps only the newest link, and a password change withdraws it', async () => {
    const cookie = await register(address('careful'));

    await requestChange(cookie, address('first')).expect(202);
    const first = tokenSentTo(address('first'));
    await requestChange(cookie, address('second')).expect(202);
    await confirmEmail(first).expect(400);

    const second = tokenSentTo(address('second'));
    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Cookie', cookie)
      .send({ currentPassword: PASSWORD, newPassword: 'another-long-passphrase' })
      .expect(200);
    await confirmEmail(second).expect(400);
  });

  it('refuses a link that has expired, or whose address has since been taken', async () => {
    const cookie = await register(address('slow'));

    await requestChange(cookie, address('expired')).expect(202);
    const expired = tokenSentTo(address('expired'));
    await prisma.emailChangeToken.updateMany({
      where: { newEmail: address('expired') },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await confirmEmail(expired).expect(400);

    await requestChange(cookie, address('wanted')).expect(202);
    const wanted = tokenSentTo(address('wanted'));
    await register(address('wanted'));
    await confirmEmail(wanted).expect(409);
    await login(address('slow')).expect(200);
  });
});

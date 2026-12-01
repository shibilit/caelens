import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

/**
 * End-to-end coverage of the auth stack against a real database.
 * Requires an applied migration; see the README.
 */
describe('Auth (e2e)', () => {
  let app: INestApplication<App>;

  const email = `e2e-${Date.now()}@example.test`;
  const password = 'a-long-enough-passphrase';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  /** Pulls one cookie's value out of a Set-Cookie header list. */
  function cookieValue(setCookie: string[] | undefined, name: string): string | undefined {
    const entry = setCookie?.find((value) => value.startsWith(`${name}=`));
    return entry?.split(';')[0]?.split('=')[1];
  }

  describe('registration and sign-in', () => {
    let accessCookie: string | undefined;
    let refreshCookie: string | undefined;

    it('registers a customer and sets both session cookies', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email: email.toUpperCase(), password, firstName: 'Test' })
        .expect(201);

      const body = response.body as { user: { email: string; role: string } };

      // Stored lower-cased, whatever casing the form was filled in with.
      expect(body.user.email).toBe(email.toLowerCase());
      expect(body.user.role).toBe('CUSTOMER');

      const setCookie = response.headers['set-cookie'] as unknown as string[];
      accessCookie = cookieValue(setCookie, 'caelens_access');
      refreshCookie = cookieValue(setCookie, 'caelens_refresh');

      expect(accessCookie).toBeDefined();
      expect(refreshCookie).toBeDefined();
      expect(setCookie.every((cookie) => cookie.includes('HttpOnly'))).toBe(true);
    });

    it('refuses a second account on the same address', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email, password })
        .expect(409);
    });

    it('returns the signed-in user for a valid cookie', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `caelens_access=${accessCookie}`)
        .expect(200);

      expect((response.body as { email: string }).email).toBe(email.toLowerCase());
    });

    it('rejects an unauthenticated request', async () => {
      await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    });

    it('gives the same answer for a wrong password and an unknown address', async () => {
      const wrongPassword = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: 'definitely-not-the-password' })
        .expect(401);

      const unknownEmail = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'nobody-at-all@example.test', password: 'definitely-not-the-password' })
        .expect(401);

      expect((wrongPassword.body as { message: string }).message).toBe(
        (unknownEmail.body as { message: string }).message,
      );
    });

    it('rejects a password below the minimum length', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email: `short-${Date.now()}@example.test`, password: 'short' })
        .expect(400);
    });

    it('strips properties the DTO does not declare', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password, role: 'ADMIN' })
        .expect(400);
    });
  });

  describe('refresh rotation', () => {
    let refreshCookie: string;

    beforeAll(async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);

      refreshCookie = cookieValue(
        response.headers['set-cookie'] as unknown as string[],
        'caelens_refresh',
      )!;
    });

    it('rotates the refresh token, and replaying the old one kills the family', async () => {
      const rotated = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `caelens_refresh=${refreshCookie}`)
        .expect(200);

      const next = cookieValue(
        rotated.headers['set-cookie'] as unknown as string[],
        'caelens_refresh',
      )!;

      expect(next).not.toBe(refreshCookie);

      // Replaying the spent token means it leaked.
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `caelens_refresh=${refreshCookie}`)
        .expect(401);

      // ...so the successor is revoked along with it.
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `caelens_refresh=${next}`)
        .expect(401);
    });
  });

  describe('authorisation', () => {
    it('refuses a customer access to admin routes', async () => {
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200);

      const access = cookieValue(
        login.headers['set-cookie'] as unknown as string[],
        'caelens_access',
      );

      await request(app.getHttpServer())
        .get('/api/v1/admin/homepage/backdrops')
        .set('Cookie', `caelens_access=${access}`)
        .expect(403);
    });

    it('refuses an anonymous request to admin routes', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/homepage/backdrops').expect(401);
    });

    it('leaves the public backdrop endpoint open', async () => {
      await request(app.getHttpServer()).get('/api/v1/homepage/backdrop').expect(200);
    });
  });

  describe('password recovery', () => {
    it('answers the same whether or not the address exists', async () => {
      const known = await request(app.getHttpServer())
        .post('/api/v1/auth/forgot-password')
        .send({ email })
        .expect(202);

      const unknown = await request(app.getHttpServer())
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'no-such-person@example.test' })
        .expect(202);

      expect(known.body).toEqual(unknown.body);
      // The token must never travel in the response.
      expect(JSON.stringify(known.body)).not.toMatch(/token/i);
    });

    it('rejects an invalid reset token', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/reset-password')
        .send({ token: 'not-a-real-token', password: 'a-long-enough-passphrase' })
        .expect(401);
    });
  });
});

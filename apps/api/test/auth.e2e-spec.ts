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
        .get('/api/v1/admin/homepage/assets')
        .set('Cookie', `caelens_access=${access}`)
        .expect(403);
    });

    it('refuses an anonymous request to admin routes', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/homepage/assets').expect(401);
    });

    it('leaves the public hero endpoint open', async () => {
      await request(app.getHttpServer()).get('/api/v1/homepage/hero').expect(200);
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

  describe('your own profile', () => {
    const owner = `e2e-profile-${Date.now()}@example.test`;
    let here: { access: string; refresh: string };
    let elsewhere: { refresh: string };

    const sessionFrom = (response: request.Response) => {
      const setCookie = response.headers['set-cookie'] as unknown as string[];
      return {
        access: cookieValue(setCookie, 'caelens_access')!,
        refresh: cookieValue(setCookie, 'caelens_refresh')!,
      };
    };

    beforeAll(async () => {
      // Two devices: this one registered, the other signed in.
      here = sessionFrom(
        await request(app.getHttpServer())
          .post('/api/v1/auth/register')
          .send({ email: owner, password, firstName: 'Arjun' })
          .expect(201),
      );
      elsewhere = sessionFrom(
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: owner, password })
          .expect(200),
      );
    });

    it('updates the name and phone, storing the phone as ten digits', async () => {
      const response = await request(app.getHttpServer())
        .patch('/api/v1/auth/me')
        .set('Cookie', `caelens_access=${here.access}`)
        .send({ firstName: '  Arjun ', lastName: 'Rao', phone: '+91 9876543210' })
        .expect(200);

      expect(response.body).toMatchObject({
        email: owner,
        firstName: 'Arjun',
        lastName: 'Rao',
        phone: '9876543210',
      });

      // Empty clears; an invalid number is refused; the email cannot change here.
      const cleared = await request(app.getHttpServer())
        .patch('/api/v1/auth/me')
        .set('Cookie', `caelens_access=${here.access}`)
        .send({ phone: '' })
        .expect(200);
      expect(cleared.body).toMatchObject({ phone: null, lastName: 'Rao' });

      await request(app.getHttpServer())
        .patch('/api/v1/auth/me')
        .set('Cookie', `caelens_access=${here.access}`)
        .send({ phone: '12345' })
        .expect(400);
      await request(app.getHttpServer())
        .patch('/api/v1/auth/me')
        .set('Cookie', `caelens_access=${here.access}`)
        .send({ email: 'someone-else@example.test' })
        .expect(400);
    });

    it('needs a session', async () => {
      await request(app.getHttpServer()).patch('/api/v1/auth/me').send({}).expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .send({ currentPassword: password, newPassword: 'another-long-passphrase' })
        .expect(401);
    });

    it('refuses a password change without the right current password', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Cookie', `caelens_access=${here.access}`)
        .send({ currentPassword: 'not-the-password', newPassword: 'another-long-passphrase' })
        .expect(400);
      expect((response.body as { message: string }).message).toMatch(/current password/i);
    });

    it('changes it, keeps this device in and signs every other one out', async () => {
      const next = 'another-long-passphrase';
      const changed = await request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Cookie', `caelens_access=${here.access}`)
        .send({ currentPassword: password, newPassword: next })
        .expect(200);

      // A new session for this device...
      const fresh = sessionFrom(changed);
      expect(fresh.refresh).toBeTruthy();
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `caelens_refresh=${fresh.refresh}`)
        .expect(200);

      // ...while the other device's refresh, and this one's old one, are dead.
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `caelens_refresh=${elsewhere.refresh}`)
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', `caelens_refresh=${here.refresh}`)
        .expect(401);

      // The old password no longer works; the new one does.
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: owner, password })
        .expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: owner, password: next })
        .expect(200);
    });
  });
});

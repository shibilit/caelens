import { validateEnv } from './env.validation';

/**
 * The production refusals.
 *
 * Each case is a setting that boots fine and then fails quietly in front of
 * customers. The test is that production says so at startup, by name.
 */

const BASE = {
  DATABASE_URL: 'postgresql://user:pass@db.internal:5432/caelens',
  JWT_ACCESS_SECRET: 'a'.repeat(48),
  JWT_REFRESH_SECRET: 'b'.repeat(48),
};

/** A production configuration that should pass. */
const GOOD_PRODUCTION = {
  ...BASE,
  NODE_ENV: 'production',
  SITE_URL: 'https://caelens.com',
  CORS_ORIGINS: 'https://caelens.com',
  COOKIE_DOMAIN: 'caelens.com',
  STORAGE_DRIVER: 'r2',
  R2_ACCOUNT_ID: 'account',
  R2_ACCESS_KEY_ID: 'key',
  R2_SECRET_ACCESS_KEY: 'secret',
  R2_BUCKET_NAME: 'caelens-media',
  R2_PUBLIC_BASE_URL: 'https://media.caelens.com',
  EMAIL_PROVIDER: 'resend',
  EMAIL_PROVIDER_API_KEY: 're_test',
  EMAIL_FROM: 'CAELENS <orders@caelens.com>',
};

function errorsFor(env: Record<string, unknown>): string {
  try {
    validateEnv(env);
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

describe('environment validation', () => {
  it('accepts a sound production configuration', () => {
    expect(errorsFor(GOOD_PRODUCTION)).toBe('');
  });

  it('accepts development defaults', () => {
    expect(errorsFor(BASE)).toBe('');
  });

  describe('in production', () => {
    it('refuses local disk storage', () => {
      // Render wipes the disk on every deploy; images would vanish.
      expect(errorsFor({ ...GOOD_PRODUCTION, STORAGE_DRIVER: 'local' })).toMatch(
        /STORAGE_DRIVER: must be "r2"/,
      );
    });

    it('refuses the log mail transport', () => {
      // It would write password-reset links into the log.
      expect(errorsFor({ ...GOOD_PRODUCTION, EMAIL_PROVIDER: 'log' })).toMatch(
        /EMAIL_PROVIDER: must be "resend"/,
      );
    });

    it('refuses a localhost CORS origin', () => {
      expect(
        errorsFor({
          ...GOOD_PRODUCTION,
          CORS_ORIGINS: 'https://caelens.com,http://localhost:3000',
        }),
      ).toMatch(/CORS_ORIGINS/);
    });

    it('refuses a loopback CORS origin written as an IP', () => {
      expect(errorsFor({ ...GOOD_PRODUCTION, CORS_ORIGINS: 'http://127.0.0.1:3000' })).toMatch(
        /CORS_ORIGINS/,
      );
    });

    it('does not mistake a real host containing "localhost" for one', () => {
      expect(errorsFor({ ...GOOD_PRODUCTION, CORS_ORIGINS: 'https://notlocalhost.example' })).toBe(
        '',
      );
    });

    it('refuses a plain-http site address', () => {
      expect(errorsFor({ ...GOOD_PRODUCTION, SITE_URL: 'http://caelens.com' })).toMatch(/SITE_URL/);
    });

    it('refuses a missing cookie domain', () => {
      expect(errorsFor({ ...GOOD_PRODUCTION, COOKIE_DOMAIN: undefined })).toMatch(/COOKIE_DOMAIN/);
    });

    it('refuses Razorpay keys without the webhook secret', () => {
      expect(
        errorsFor({
          ...GOOD_PRODUCTION,
          RAZORPAY_KEY_ID: 'rzp_live_x',
          RAZORPAY_KEY_SECRET: 'secret-x',
        }),
      ).toMatch(/RAZORPAY_WEBHOOK_SECRET/);
    });

    it('allows a cash-on-delivery-only launch with no Razorpay keys', () => {
      expect(errorsFor(GOOD_PRODUCTION)).toBe('');
    });

    it('reports every problem at once, not one per restart', () => {
      const message = errorsFor({
        ...GOOD_PRODUCTION,
        STORAGE_DRIVER: 'local',
        EMAIL_PROVIDER: 'log',
        SITE_URL: 'http://localhost:3000',
      });

      expect(message).toMatch(/STORAGE_DRIVER/);
      expect(message).toMatch(/EMAIL_PROVIDER/);
      expect(message).toMatch(/SITE_URL/);
    });
  });

  describe('in any environment', () => {
    it('treats a blank URL line copied from .env.example as unset', () => {
      // dotenv reads `R2_PUBLIC_BASE_URL=` as an empty string.
      expect(errorsFor({ ...BASE, R2_PUBLIC_BASE_URL: '', ALERT_WEBHOOK_URL: '' })).toBe('');
    });

    it('needs every R2 setting once R2 is chosen', () => {
      expect(errorsFor({ ...BASE, STORAGE_DRIVER: 'r2', R2_ACCOUNT_ID: 'x' })).toMatch(
        /R2_BUCKET_NAME: is required/,
      );
    });

    it('needs a key and a sender once Resend is chosen', () => {
      const message = errorsFor({ ...BASE, EMAIL_PROVIDER: 'resend' });

      expect(message).toMatch(/EMAIL_PROVIDER_API_KEY/);
      expect(message).toMatch(/EMAIL_FROM/);
    });

    it('still refuses the same secret for webhooks and the API key', () => {
      expect(
        errorsFor({
          ...BASE,
          RAZORPAY_KEY_ID: 'k',
          RAZORPAY_KEY_SECRET: 'same',
          RAZORPAY_WEBHOOK_SECRET: 'same',
        }),
      ).toMatch(/RAZORPAY_WEBHOOK_SECRET: must differ/);
    });
  });
});

import { z } from 'zod';

/**
 * Environment contract for the API.
 *
 * The application refuses to boot when a required variable is missing or
 * malformed — a misconfigured service must fail loudly at startup rather than
 * fail quietly later, during a payment or an order write.
 */
/**
 * An optional URL where an empty value means "not set".
 *
 * `.env.example` ships `R2_PUBLIC_BASE_URL=` with nothing after it, and dotenv
 * reads that as an empty string, not as absent — which `.url()` rejects. A
 * blank line copied from the example must not stop the API booting.
 */
const optionalUrl = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().url().optional(),
);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    API_GLOBAL_PREFIX: z.string().min(1).default('api/v1'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    /** Comma-separated list of browser origins allowed to call this API. */
    CORS_ORIGINS: z.string().default('http://localhost:3000'),

    // --- Auth ---------------------------------------------------------------
    // Short secrets are rejected outright: a guessable signing key defeats every
    // other control in the auth stack.
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('30d'),
    /** Cookie domain. Leave empty for host-only cookies in development. */
    COOKIE_DOMAIN: z.string().optional(),

    // --- Cloudflare Turnstile (the "are you a person" check) -------------------
    /** Server-side secret from the Turnstile widget. Unset turns the check off. */
    TURNSTILE_SECRET_KEY: z.string().optional(),
    /** Only for tests: where to ask. Defaults to Cloudflare's own address. */
    TURNSTILE_VERIFY_URL: z
      .string()
      .url()
      .optional()
      .or(z.literal('').transform(() => undefined)),
    /** Failed sign-ins for an address before the check is asked for on sign-in. */
    TURNSTILE_LOGIN_AFTER_FAILURES: z.coerce.number().int().min(1).max(20).default(3),

    // --- The dashboard on its own hostname -----------------------------------
    /**
     * The hostname the dashboard is served on, e.g. control.example.com. When
     * set, staff sign in only there and customers only on the shop's hosts,
     * dashboard sessions use their own host-only cookies, and dashboard routes
     * answer 404 anywhere else. Leave empty to keep everything on one host.
     */
    ADMIN_HOST: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/, 'must be a hostname such as control.example.com')
      .optional()
      .or(z.literal('').transform(() => undefined)),
    /**
     * Refunds, payouts and customer-data exports need a recent re-confirmation of
     * the password and code. On whenever ADMIN_HOST is set; `true` or `false` here
     * overrides that. STEP_UP_MINUTES is how long one confirmation is good for.
     */
    STEP_UP_REQUIRED: z.enum(['true', 'false']).optional(),
    STEP_UP_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
    /** How long a staff session may sit unused, and how long it may last in all. */
    ADMIN_IDLE_TTL: z.string().default('2h'),
    ADMIN_ABSOLUTE_TTL: z.string().default('12h'),
    /**
     * 32 random bytes, base64: openssl rand -base64 32. Encrypts the
     * authenticator secrets in the database. Changing it locks every staff
     * account out of their second step, so keep it with the other secrets.
     */
    MFA_ENCRYPTION_KEY: z
      .string()
      .optional()
      .refine((value) => !value || Buffer.from(value, 'base64').length === 32, {
        message: 'must be 32 random bytes in base64: openssl rand -base64 32',
      }),
    /** `true` makes every staff account set up an authenticator. Defaults on when ADMIN_HOST is set. */
    MFA_REQUIRED: z.enum(['true', 'false']).optional(),

    // --- Uploads ------------------------------------------------------------
    UPLOADS_DIR: z.string().default('./uploads'),
    UPLOADS_PUBLIC_BASE_URL: z.string().default('http://localhost:3001/uploads'),
    UPLOADS_MAX_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(8 * 1024 * 1024),

    /**
     * Proxies between the visitor and the API. 1 for Render on its own; 2 if
     * Cloudflare also proxies api.caelens.com (orange cloud). Rate limits
     * are keyed on the visitor's IP, so getting this wrong makes everyone
     * share one limit — or lets anyone choose their own.
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),

    /**
     * A header that names the visitor's real address, set by a proxy you trust
     * to overwrite it (on Cloudflare: `cf-connecting-ip`). Leave empty to use
     * what TRUST_PROXY_HOPS works out. Only set it when every request reaches
     * the API through that proxy, or a visitor could choose their own address.
     */
    CLIENT_IP_HEADER: z.string().trim().toLowerCase().optional(),

    // --- Sign-in protection -------------------------------------------------
    /** Wrong passwords for one email, within the window, before it is locked. */
    LOGIN_MAX_FAILURES: z.coerce.number().int().min(3).max(100).optional(),
    LOGIN_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).optional(),
    LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).optional(),

    /**
     * The API's public address, e.g. https://api.caelens.com. Optional: with
     * it, newsletters carry a one-click unsubscribe for mail programs.
     */
    API_PUBLIC_URL: optionalUrl,

    /** Where the storefront lives. Links in emails point here. */
    SITE_URL: z.string().url().default('http://localhost:3000'),

    // --- Storage ------------------------------------------------------------
    /** 'local' in development; 'r2' in production (see the check below). */
    STORAGE_DRIVER: z.enum(['local', 'r2']).default('local'),
    R2_ACCOUNT_ID: z.string().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET_NAME: z.string().optional(),
    /** The bucket's public URL: an r2.dev address or a custom domain. */
    R2_PUBLIC_BASE_URL: optionalUrl,

    // --- Email --------------------------------------------------------------
    /** 'log' writes messages to the console. Refused in production. */
    /** Cash on delivery orders one phone number may have on the way at once. */
    COD_OPEN_ORDER_LIMIT: z.coerce.number().int().positive().optional(),
    EMAIL_PROVIDER: z.enum(['log', 'resend']).default('log'),
    EMAIL_PROVIDER_API_KEY: z.string().optional(),
    /** e.g. "CAELENS <orders@caelens.com>" — the domain must be verified. */
    EMAIL_FROM: z.string().optional(),

    /**
     * Optional. A Slack or Discord incoming-webhook URL that receives a short
     * message whenever the API answers with a 5xx. Free, and enough to hear
     * about a broken checkout before a customer has to tell you.
     */
    ALERT_WEBHOOK_URL: optionalUrl,

    // --- Payments -----------------------------------------------------------
    // Optional, so the rest of the shop runs without a gateway. Prepaid
    // checkout reports that it is unavailable rather than failing obscurely.
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    /// Set when creating the webhook endpoint in the Razorpay dashboard. It is
    /// a different secret from the API key secret, and must be.
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if ((env.MFA_REQUIRED === 'true' || env.ADMIN_HOST) && env.NODE_ENV === 'production') {
      if (!env.MFA_ENCRYPTION_KEY) {
        ctx.addIssue({
          code: 'custom',
          path: ['MFA_ENCRYPTION_KEY'],
          message:
            'is required in production when ADMIN_HOST or MFA_REQUIRED is set: staff cannot be asked for a code without it.',
        });
      }
    }

    // Half-configured payments are worse than none: the key id without the
    // secret produces a checkout that opens and can never be verified.
    const keys = [env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET];
    if (keys.some(Boolean) && !keys.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['RAZORPAY_KEY_SECRET'],
        message: 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set together',
      });
    }

    if (env.RAZORPAY_WEBHOOK_SECRET && env.RAZORPAY_WEBHOOK_SECRET === env.RAZORPAY_KEY_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['RAZORPAY_WEBHOOK_SECRET'],
        message:
          'must differ from RAZORPAY_KEY_SECRET — they protect different things and leak differently',
      });
    }

    if (env.STORAGE_DRIVER === 'r2') {
      for (const key of [
        'R2_ACCOUNT_ID',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
        'R2_BUCKET_NAME',
        'R2_PUBLIC_BASE_URL',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when STORAGE_DRIVER=r2',
          });
        }
      }
    }

    if (env.EMAIL_PROVIDER === 'resend') {
      for (const key of ['EMAIL_PROVIDER_API_KEY', 'EMAIL_FROM'] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when EMAIL_PROVIDER=resend',
          });
        }
      }
    }

    if (env.NODE_ENV === 'production') {
      productionChecks(env, ctx);
    }

    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'must differ from JWT_ACCESS_SECRET',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Settings that are fine on a laptop and wrong in production.
 *
 * Each of these has failed quietly for somebody: the service boots, the shop
 * looks fine, and the problem surfaces days later as lost images, a customer
 * who cannot reset their password, or a browser refusing every request. So
 * production refuses to start instead, and says which line to fix.
 */
function productionChecks(
  env: {
    STORAGE_DRIVER: string;
    EMAIL_PROVIDER: string;
    CORS_ORIGINS: string;
    SITE_URL: string;
    COOKIE_DOMAIN?: string;
    RAZORPAY_KEY_ID?: string;
    RAZORPAY_WEBHOOK_SECRET?: string;
  },
  ctx: z.RefinementCtx,
): void {
  if (env.STORAGE_DRIVER !== 'r2') {
    ctx.addIssue({
      code: 'custom',
      path: ['STORAGE_DRIVER'],
      message:
        'must be "r2" in production. Hosts like Render wipe the local disk on every deploy, so uploaded images would vanish.',
    });
  }

  if (env.EMAIL_PROVIDER !== 'resend') {
    ctx.addIssue({
      code: 'custom',
      path: ['EMAIL_PROVIDER'],
      message:
        'must be "resend" in production. The "log" transport writes password-reset links to the log, where anyone with log access could use them.',
    });
  }

  const local = /(^|\/\/)(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/;

  if (env.CORS_ORIGINS.split(',').some((origin) => local.test(origin.trim()))) {
    ctx.addIssue({
      code: 'custom',
      path: ['CORS_ORIGINS'],
      message:
        'still lists a localhost origin. List only the storefront, e.g. https://caelens.com.',
    });
  }

  if (local.test(env.SITE_URL) || !env.SITE_URL.startsWith('https://')) {
    ctx.addIssue({
      code: 'custom',
      path: ['SITE_URL'],
      message: 'must be the public https:// address of the storefront — email links point at it.',
    });
  }

  // The storefront (caelens.com) and the API (api.caelens.com) are different
  // hosts. A cookie the API sets without a domain belongs to api.caelens.com
  // alone, so the storefront's server never sees it — and every signed-in
  // page renders as signed out. Scoping it to the parent domain fixes that.
  if (!env.COOKIE_DOMAIN) {
    ctx.addIssue({
      code: 'custom',
      path: ['COOKIE_DOMAIN'],
      message:
        'must be set in production, e.g. "caelens.com", so the storefront on caelens.com can read sessions the API on api.caelens.com sets.',
    });
  }

  // Payments are optional (COD-only is a valid launch), but keys without the
  // webhook secret means prepaid orders that can never be confirmed.
  if (env.RAZORPAY_KEY_ID && !env.RAZORPAY_WEBHOOK_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['RAZORPAY_WEBHOOK_SECRET'],
      message:
        'is required alongside the Razorpay keys. Without it, a customer whose browser closes after paying is never marked paid.',
    });
  }
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  return result.data;
}

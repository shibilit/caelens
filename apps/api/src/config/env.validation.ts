import { z } from 'zod';

/**
 * Environment contract for the API.
 *
 * The application refuses to boot when a required variable is missing or
 * malformed — a misconfigured service must fail loudly at startup rather than
 * fail quietly later, during a payment or an order write.
 */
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

    // --- Uploads ------------------------------------------------------------
    UPLOADS_DIR: z.string().default('./uploads'),
    UPLOADS_PUBLIC_BASE_URL: z.string().default('http://localhost:3001/uploads'),
    UPLOADS_MAX_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(8 * 1024 * 1024),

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

    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'must differ from JWT_ACCESS_SECRET',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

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

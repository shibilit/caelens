import { z } from 'zod';

export const dependencyHealthSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error']),
  latencyMs: z.number().nonnegative().optional(),
  message: z.string().optional(),
});

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error']),
  service: z.string(),
  version: z.string(),
  environment: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.string(),
  dependencies: z.object({
    database: dependencyHealthSchema,
  }),
});

export type HealthResponseSchema = z.infer<typeof healthResponseSchema>;

import type { Env } from './env.validation';

export interface AppConfig {
  nodeEnv: Env['NODE_ENV'];
  port: number;
  globalPrefix: string;
  corsOrigins: string[];
  databaseUrl: string;
  isProduction: boolean;
}

/**
 * Maps validated environment variables onto a typed config object.
 * Nothing else in the application should read `process.env` directly.
 */
export function buildAppConfig(env: Env): AppConfig {
  return {
    nodeEnv: env.NODE_ENV,
    port: env.API_PORT,
    globalPrefix: env.API_GLOBAL_PREFIX,
    corsOrigins: env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    databaseUrl: env.DATABASE_URL,
    isProduction: env.NODE_ENV === 'production',
  };
}

export const APP_CONFIG_KEY = 'app' as const;

export const appConfiguration = (): { app: AppConfig } => ({
  app: buildAppConfig(process.env as unknown as Env),
});

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from './generated/prisma/client';

/**
 * Builds the `pg` driver adapter Prisma 7 uses to talk to PostgreSQL.
 *
 * Prisma 7 ships no Rust query engine: a Node.js driver owns the connection,
 * so the connection string is supplied at runtime rather than in the schema.
 */
export function createPrismaAdapter(connectionString?: string): PrismaPg {
  const url = connectionString ?? process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env and point it at your PostgreSQL instance.',
    );
  }

  return new PrismaPg({ connectionString: url });
}

export interface PrismaClientOptions {
  /** PostgreSQL connection string. Defaults to `process.env.DATABASE_URL`. */
  connectionString?: string;
  /** Emit query logs. Useful in development, noisy in production. */
  logQueries?: boolean;
}

/** Standalone client for scripts, seeds and tests. Nest uses PrismaService. */
export function createPrismaClient(options: PrismaClientOptions = {}): PrismaClient {
  return new PrismaClient({
    adapter: createPrismaAdapter(options.connectionString),
    log: options.logQueries ? ['query', 'warn', 'error'] : ['warn', 'error'],
  });
}

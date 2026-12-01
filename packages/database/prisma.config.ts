import path from 'node:path';

import { config as loadEnv } from 'dotenv';
import { defineConfig, env } from 'prisma/config';

// Development reads the single .env at the repository root; in production the
// hosting platform injects DATABASE_URL directly.
loadEnv({ path: path.resolve(__dirname, '..', '..', '.env'), quiet: true });

export default defineConfig({
  // A folder, not a file: every .prisma inside is read.
  schema: path.join(__dirname, 'prisma', 'schema'),
  migrations: {
    path: path.join(__dirname, 'prisma', 'migrations'),
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});

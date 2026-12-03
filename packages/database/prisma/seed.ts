import path from 'node:path';

import { ARGON2_PARAMS } from '@caelens/shared';
import { Algorithm, hash } from '@node-rs/argon2';
import { config as loadEnv } from 'dotenv';
import { randomBytes } from 'node:crypto';

loadEnv({ path: path.resolve(__dirname, '..', '..', '..', '.env'), quiet: true });

/* eslint-disable no-console */
import { createPrismaClient } from '../src/client';
import { UserRole } from '../src/generated/prisma/enums';
import { seedCampaigns } from './seeds/campaigns';
import { seedCatalogue } from './seeds/catalogue';
import { seedShipping } from './seeds/shipping';

const prisma = createPrismaClient();

/**
 * Development seed.
 *
 * Creates the administrator account and a starter catalogue. Idempotent: run
 * it as often as you like. Production applies migrations with
 * `prisma migrate deploy` and never runs this.
 *
 * Set SEED_DEMO_CATALOGUE=false to seed only the administrator.
 */
async function main(): Promise<void> {
  await seedAdministrator();

  if (process.env.SEED_DEMO_CATALOGUE !== 'false') {
    console.log('');
    await seedCatalogue(prisma);
    console.log('');
    await seedCampaigns(prisma);
    console.log('');
    await seedShipping(prisma);
  }
}

/**
 * The administrator account. The password comes from SEED_ADMIN_PASSWORD when
 * set; otherwise a random one is generated and printed once. Nothing writes it
 * to disk, and an existing administrator's password is never overwritten.
 */
async function seedAdministrator(): Promise<void> {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@caelens.local').toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });

  if (existing?.passwordHash) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: UserRole.ADMIN, isActive: true },
    });
    console.log(`Administrator already set up: ${adminEmail}`);
    console.log('Its password was left alone. Use the forgot-password flow to change it.');
    return;
  }

  const generated = !process.env.SEED_ADMIN_PASSWORD;
  const password = process.env.SEED_ADMIN_PASSWORD ?? randomBytes(12).toString('base64url');
  const passwordHash = await hash(password, { algorithm: Algorithm.Argon2id, ...ARGON2_PARAMS });

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { passwordHash, role: UserRole.ADMIN, isActive: true },
    create: {
      email: adminEmail,
      passwordHash,
      role: UserRole.ADMIN,
      firstName: 'CAELENS',
      lastName: 'Administrator',
      isActive: true,
    },
  });

  console.log(`Administrator ready: ${admin.email}`);

  if (generated) {
    console.log('');
    console.log('  Generated password (shown once, not stored anywhere):');
    console.log(`    ${password}`);
    console.log('');
    console.log('  Sign in at /admin/login and change it. Set SEED_ADMIN_PASSWORD to choose');
    console.log('  your own instead.');
  }
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });

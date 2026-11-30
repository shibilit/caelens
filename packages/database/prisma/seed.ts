import path from 'node:path';

import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(__dirname, '..', '..', '..', '.env'), quiet: true });

/* eslint-disable no-console */
import { createPrismaClient } from '../src/client';
import { UserRole } from '../src/generated/prisma/enums';

const prisma = createPrismaClient();

/**
 * Milestone 1 seed.
 *
 * Creates the initial administrator *record* only. No password is set here —
 * credentials are issued through the auth flow in M2, so this seed can never
 * put a known password into a real database.
 */
async function main(): Promise<void> {
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@caelens.local';

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { role: UserRole.ADMIN, isActive: true },
    create: {
      email: adminEmail,
      role: UserRole.ADMIN,
      firstName: 'CAELENS',
      lastName: 'Administrator',
      isActive: true,
    },
  });

  console.log(`Seeded administrator account: ${admin.email} (${admin.id})`);
  console.log('No password is set. Issue credentials through the M2 auth flow.');
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });

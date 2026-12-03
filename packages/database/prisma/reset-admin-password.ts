import path from 'node:path';

import { ARGON2_PARAMS } from '@caelens/shared';
import { Algorithm, hash } from '@node-rs/argon2';
import { config as loadEnv } from 'dotenv';
import { randomBytes } from 'node:crypto';

loadEnv({ path: path.resolve(__dirname, '..', '..', '..', '.env'), quiet: true });

/* eslint-disable no-console */
import { createPrismaClient } from '../src/client';
import { UserRole } from '../src/generated/prisma/enums';

/**
 * Sets a new password for a staff or administrator account.
 *
 * The seed deliberately never overwrites an existing administrator's password,
 * which is right — but it leaves nowhere to turn when the one printed at
 * install time is lost, and the forgot-password flow needs email that is not
 * wired up in development.
 *
 * Only ever for local development. In production the password-reset flow is
 * the way, because it proves the person asking can read the mailbox.
 *
 * Usage:
 *   pnpm db:admin:password                       # generates one and prints it
 *   SEED_ADMIN_PASSWORD=… pnpm db:admin:password # uses yours
 *   SEED_ADMIN_EMAIL=…    pnpm db:admin:password # a different account
 */
async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run against a production environment.');
    console.error('Use the password-reset flow instead: it verifies the mailbox.');
    process.exitCode = 1;
    return;
  }

  const prisma = createPrismaClient();

  try {
    const email = (process.env.SEED_ADMIN_EMAIL ?? 'admin@caelens.local').toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      console.error(`No account found for ${email}. Run \`pnpm db:seed\` first.`);
      process.exitCode = 1;
      return;
    }

    if (user.role === UserRole.CUSTOMER) {
      console.error(`${email} is a customer account, not staff. Refusing.`);
      process.exitCode = 1;
      return;
    }

    const supplied = process.env.SEED_ADMIN_PASSWORD;
    // base64url of 18 bytes: 24 characters, no ambiguous punctuation to
    // mistype, and well past anything worth guessing at.
    const password = supplied ?? randomBytes(18).toString('base64url');

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hash(password, { algorithm: Algorithm.Argon2id, ...ARGON2_PARAMS }),
        isActive: true,
      },
    });

    // Every refresh session is dropped: a password change that leaves old
    // sessions alive has not really changed anything.
    const { count } = await prisma.refreshSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    console.log(`Password reset for ${email}.`);
    console.log(`${count} existing session(s) revoked.`);

    if (!supplied) {
      console.log('');
      console.log('  New password (shown once, not stored anywhere):');
      console.log(`    ${password}`);
      console.log('');
      console.log('  Sign in at /admin/login and change it.');
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error('Could not reset the password:', error);
  process.exitCode = 1;
});

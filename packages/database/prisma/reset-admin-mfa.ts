import path from 'node:path';

import { config as loadEnv } from 'dotenv';

loadEnv({ path: path.resolve(__dirname, '..', '..', '..', '.env'), quiet: true });

/* eslint-disable no-console */
import { createPrismaClient } from '../src/client';
import { UserRole } from '../src/generated/prisma/enums';

/**
 * Switches off the authenticator for one staff account, for someone who has lost
 * both their phone and their recovery codes. At the next sign-in they set up a
 * new authenticator, the way they did the first time.
 *
 * This is the one way past the second step, so it is deliberately only
 * available to someone who already holds the database: on the server, by hand.
 * It needs the email named twice, so a stray run cannot touch the wrong
 * account, it signs the person out everywhere, and it leaves a line in the
 * audit log.
 *
 * Usage, on the server:
 *   docker compose --profile tools run --rm -e MFA_RESET_EMAIL=admin@example.com \
 *     migrate pnpm exec tsx prisma/reset-admin-mfa.ts
 * Locally:
 *   MFA_RESET_EMAIL=admin@caelens.local pnpm db:admin:mfa-reset
 */
async function main(): Promise<void> {
  const email = process.env.MFA_RESET_EMAIL?.trim().toLowerCase();

  if (!email) {
    console.error('Set MFA_RESET_EMAIL to the staff account whose authenticator to reset.');
    process.exitCode = 1;
    return;
  }

  const prisma = createPrismaClient();

  try {
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      console.error(`No account found for ${email}.`);
      process.exitCode = 1;
      return;
    }

    if (user.role === UserRole.CUSTOMER) {
      console.error(`${email} is a customer account, not staff. Refusing.`);
      process.exitCode = 1;
      return;
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { mfaSecretEnc: null, mfaEnabledAt: null, mfaLastStep: null },
      }),
      prisma.mfaRecoveryCode.deleteMany({ where: { userId: user.id } }),
      // Whoever was signed in as them is signed out, in case that was the problem.
      prisma.refreshSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      prisma.auditLog.create({
        data: {
          actorId: null,
          action: 'security.mfa_reset',
          entityType: 'user',
          entityId: user.id,
          metadata: { via: 'command line, by someone with access to the database' },
        },
      }),
    ]);

    console.log(`Authenticator reset for ${email}. All their sessions were ended.`);
    console.log('At their next sign-in they will be asked to set up a new one.');
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error('Could not reset the authenticator:', error);
  process.exitCode = 1;
});

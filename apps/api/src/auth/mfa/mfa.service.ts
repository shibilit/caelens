import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole, type User } from '@caelens/database';
import { randomBytes } from 'node:crypto';

import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { LoginGuardService } from '../login-guard.service';
import { PasswordService } from '../password.service';
import { decryptSecret, encryptSecret } from './mfa-crypto';
import { generateSecret, otpauthUri, verifyTotp } from './totp';

export type MfaRequirement = 'none' | 'verify' | 'enroll';
export type ChallengePurpose = 'verify' | 'enroll';

/** How long the step between password and code lasts. */
const CHALLENGE_SECONDS = 5 * 60;
const CHALLENGE_AUDIENCE = 'caelens-mfa';

/** Wrong codes allowed before the account's second step is locked for a while. */
const MAX_CODE_FAILURES = 5;
const RECOVERY_CODE_COUNT = 8;

export function isStaff(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.STAFF;
}

/**
 * The second step of signing in to the dashboard: a six-digit code from an
 * authenticator app, or one of the recovery codes given at enrolment.
 *
 * Only staff and administrators are asked. A correct password alone never
 * produces a session for them: it produces a five-minute "challenge" that is
 * good for nothing except finishing this step.
 */
@Injectable()
export class MfaService {
  private readonly logger = new Logger(MfaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
    private readonly passwords: PasswordService,
    private readonly guard: LoginGuardService,
    private readonly audit: AuditService,
  ) {}

  private get key(): string | undefined {
    return this.config.get<string>('MFA_ENCRYPTION_KEY') || undefined;
  }

  /** Whether staff must have a second step. On whenever the dashboard has its own hostname. */
  private get required(): boolean {
    const setting = this.config.get<string>('MFA_REQUIRED');
    if (setting === 'true') return true;
    if (setting === 'false') return false;
    return Boolean(this.config.get<string>('ADMIN_HOST'));
  }

  requirement(user: Pick<User, 'role' | 'mfaEnabledAt'>): MfaRequirement {
    if (!isStaff(user.role) || !this.key) return 'none';
    if (user.mfaEnabledAt) return 'verify';
    return this.required ? 'enroll' : 'none';
  }

  /** The proof that the password was right, redeemable only for the next step. */
  async challengeFor(userId: string, purpose: ChallengePurpose): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, purpose },
      {
        // Not the access secret: this token must never be accepted as a session.
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        audience: CHALLENGE_AUDIENCE,
        expiresIn: CHALLENGE_SECONDS,
      },
    );
  }

  async readChallenge(token: string, purpose: ChallengePurpose): Promise<User> {
    let payload: { sub?: string; purpose?: string };

    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        audience: CHALLENGE_AUDIENCE,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('That sign-in has timed out. Please start again.');
    }

    if (payload.purpose !== purpose || !payload.sub) {
      throw new UnauthorizedException('That sign-in has timed out. Please start again.');
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user?.isActive || !isStaff(user.role)) {
      throw new UnauthorizedException('That sign-in has timed out. Please start again.');
    }

    return user;
  }

  /** Starts enrolment: makes a secret, keeps it encrypted but switched off until proven. */
  async beginEnrolment(user: User): Promise<{ secret: string; otpauthUri: string }> {
    const key = this.requireKey();
    if (user.mfaEnabledAt) throw new UnauthorizedException('Two-step sign-in is already set up.');

    const secret = generateSecret();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaSecretEnc: encryptSecret(secret, key), mfaLastStep: null },
    });

    return { secret, otpauthUri: otpauthUri(secret, user.email) };
  }

  /**
   * Finishes enrolment: the first code from the app proves it was set up
   * correctly. Switches the second step on and returns recovery codes, the only
   * time they are ever shown.
   */
  async completeEnrolment(user: User, code: string): Promise<string[]> {
    const key = this.requireKey();
    await this.guard.assertAllowed(`mfa:${user.id}`);

    if (user.mfaEnabledAt || !user.mfaSecretEnc) {
      throw new UnauthorizedException('That sign-in has timed out. Please start again.');
    }

    const step = verifyTotp(decryptSecret(user.mfaSecretEnc, key), code);
    if (step === null) await this.fail(user, 'enrolment');

    const recovery = Array.from({ length: RECOVERY_CODE_COUNT }, () => newRecoveryCode());

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { mfaEnabledAt: new Date(), mfaLastStep: step },
      }),
      this.prisma.mfaRecoveryCode.deleteMany({ where: { userId: user.id } }),
      this.prisma.mfaRecoveryCode.createMany({
        data: recovery.map((value) => ({ userId: user.id, codeHash: this.hashRecovery(value) })),
      }),
    ]);

    await this.guard.clear(`mfa:${user.id}`);
    await this.audit.record({
      actorId: user.id,
      action: 'auth.mfa_enrolled',
      entityType: 'user',
      entityId: user.id,
    });

    return recovery;
  }

  /** The second step of a normal sign-in. Throws unless the code (or a recovery code) is good. */
  async verify(user: User, code: string): Promise<void> {
    const key = this.requireKey();
    await this.guard.assertAllowed(`mfa:${user.id}`);

    if (!user.mfaEnabledAt || !user.mfaSecretEnc) {
      throw new UnauthorizedException('That sign-in has timed out. Please start again.');
    }

    const trimmed = code.trim();

    if (/^\d{6}$/.test(trimmed)) {
      const step = verifyTotp(decryptSecret(user.mfaSecretEnc, key), trimmed, {
        lastStep: user.mfaLastStep,
      });

      if (step !== null) {
        // Conditional on the step being newer than the last one used, so two
        // requests carrying the same code cannot both succeed.
        const claimed = await this.prisma.user.updateMany({
          where: { id: user.id, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] },
          data: { mfaLastStep: step },
        });
        if (claimed.count === 1) {
          await this.guard.clear(`mfa:${user.id}`);
          return;
        }
      }
    } else if (/^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$/.test(trimmed)) {
      const used = await this.prisma.mfaRecoveryCode.updateMany({
        where: { userId: user.id, codeHash: this.hashRecovery(trimmed), usedAt: null },
        data: { usedAt: new Date() },
      });
      if (used.count === 1) {
        await this.guard.clear(`mfa:${user.id}`);
        await this.audit.record({
          actorId: user.id,
          action: 'security.mfa_recovery_code_used',
          entityType: 'user',
          entityId: user.id,
        });
        return;
      }
    }

    await this.fail(user, 'sign-in');
  }

  private async fail(user: User, during: string): Promise<never> {
    const { failures, locked } = await this.guard.recordFailure(
      `mfa:${user.id}`,
      MAX_CODE_FAILURES,
    );

    await this.audit.record({
      actorId: user.id,
      action: locked ? 'security.mfa_locked' : 'security.mfa_failed',
      entityType: 'user',
      entityId: user.id,
      metadata: { during, failures },
    });
    if (locked)
      this.logger.warn(`Second step locked for a staff account after ${failures} failures`);

    throw new UnauthorizedException('That code is not right. Check the app and try again.');
  }

  private requireKey(): string {
    const key = this.key;
    if (!key) throw new ServiceUnavailableException('Two-step sign-in is not configured.');
    return key;
  }

  private hashRecovery(value: string): string {
    return this.passwords.hashToken(value.replace(/-/g, '').toUpperCase());
  }
}

/** Ten characters in two groups, e.g. `K7QX2-M9PDA`: easy to read out and type. */
function newRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(10);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`;
}

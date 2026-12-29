import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../prisma/prisma.service';

/** What the limits are, in the numbers the SQL needs. */
export interface LoginLimits {
  /** Failures within one window that lock the address. */
  maxFailures: number;
  windowSeconds: number;
  lockSeconds: number;
}

export const DEFAULT_LOGIN_LIMITS: LoginLimits = {
  maxFailures: 15,
  windowSeconds: 15 * 60,
  lockSeconds: 15 * 60,
};

/**
 * Slows down password guessing that is spread across many visitors.
 *
 * The limit on each visitor's address stops one machine from hammering the
 * sign-in. It does nothing against an attacker who tries one password from
 * each of a thousand addresses. So failures are also counted per email, and
 * once an address has been wrong too often it refuses further attempts for a
 * while, whoever is asking.
 *
 * Every address is counted the same way, registered or not, and a locked one
 * gets the same answer whatever it is, so the lock cannot be used to find out
 * which addresses have accounts.
 *
 * One visitor cannot lock someone out alone: the per-address limit lets a
 * single machine make only ten attempts in the time it takes to reach fifteen.
 * Resetting the password, which proves the person owns the mailbox, clears it.
 */
@Injectable()
export class LoginGuardService {
  private readonly logger = new Logger(LoginGuardService.name);
  private readonly limits: LoginLimits;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.limits = {
      maxFailures: config.get<number>('LOGIN_MAX_FAILURES', DEFAULT_LOGIN_LIMITS.maxFailures),
      windowSeconds:
        config.get<number>('LOGIN_WINDOW_MINUTES', DEFAULT_LOGIN_LIMITS.windowSeconds / 60) * 60,
      lockSeconds:
        config.get<number>('LOGIN_LOCK_MINUTES', DEFAULT_LOGIN_LIMITS.lockSeconds / 60) * 60,
    };
  }

  /** Refuses the attempt, before any password is checked, if the address is locked. */
  async assertAllowed(email: string): Promise<void> {
    const row = await this.prisma.loginAttempt.findUnique({ where: { email } });

    if (row?.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
      const minutes = Math.max(1, Math.ceil((row.lockedUntil.getTime() - Date.now()) / 60_000));

      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Too many sign-in attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or reset your password.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * Counts a failure and says whether it has just locked the address.
   *
   * One statement, so two failures arriving together cannot both read the old
   * count and both write the same new one.
   */
  async recordFailure(
    email: string,
    /** A stricter limit than the sign-in default, for the six-digit code step. */
    limit?: number,
  ): Promise<{ failures: number; locked: boolean }> {
    const { windowSeconds, lockSeconds } = this.limits;
    const maxFailures = limit ?? this.limits.maxFailures;

    const rows = await this.prisma.$queryRaw<
      Array<{ failures: number; locked_until: Date | null }>
    >`
      INSERT INTO login_attempts (email, failures, window_started_at, locked_until, updated_at)
      VALUES (${email}, 1, now(), NULL, now())
      ON CONFLICT (email) DO UPDATE SET
        failures = CASE
          WHEN login_attempts.window_started_at < now() - make_interval(secs => ${windowSeconds})
          THEN 1
          ELSE login_attempts.failures + 1
        END,
        window_started_at = CASE
          WHEN login_attempts.window_started_at < now() - make_interval(secs => ${windowSeconds})
          THEN now()
          ELSE login_attempts.window_started_at
        END,
        locked_until = CASE
          WHEN (
            CASE
              WHEN login_attempts.window_started_at < now() - make_interval(secs => ${windowSeconds})
              THEN 1
              ELSE login_attempts.failures + 1
            END
          ) >= ${maxFailures}
          THEN now() + make_interval(secs => ${lockSeconds})
          ELSE NULL
        END,
        updated_at = now()
      RETURNING failures, locked_until
    `;

    const row = rows[0];
    const locked = Boolean(row?.locked_until && row.locked_until.getTime() > Date.now());

    // Old rows are swept now and then, so the table stays small without a
    // separate job to run.
    if (Math.random() < 0.02) void this.sweep();

    return { failures: row?.failures ?? 1, locked };
  }

  /** Failures counted against this address in the current window, for deciding when to ask for the check. */
  async recentFailures(email: string): Promise<number> {
    const row = await this.prisma.loginAttempt.findUnique({ where: { email } });
    if (!row) return 0;

    const windowMs = this.limits.windowSeconds * 1000;
    return row.windowStartedAt.getTime() < Date.now() - windowMs ? 0 : row.failures;
  }

  /** A correct password, or a completed reset, wipes the count. */
  async clear(email: string): Promise<void> {
    await this.prisma.loginAttempt.deleteMany({ where: { email } });
  }

  private async sweep(): Promise<void> {
    try {
      await this.prisma.loginAttempt.deleteMany({
        where: {
          updatedAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          OR: [{ lockedUntil: null }, { lockedUntil: { lt: new Date() } }],
        },
      });
    } catch (error) {
      this.logger.warn(
        `Could not sweep old sign-in counts: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

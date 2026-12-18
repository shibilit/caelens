import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, UserRole, type User } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUserDto } from './dto/auth-response.dto';
import { LoginGuardService } from './login-guard.service';
import { isStaff, MfaService } from './mfa/mfa.service';
import { TurnstileService } from './turnstile.service';
import { PasswordService } from './password.service';
import { TokenService, type IssuedTokens, type SessionContext } from './token.service';

/** How long a password-reset link stays usable. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** How long the link that moves an account to a new email stays usable. */
export const EMAIL_CHANGE_TTL_MS = 60 * 60 * 1000;

/** Reset emails one account will be sent in an hour, however many ask. */
const MAX_RESET_EMAILS_PER_HOUR = 3;

export interface SignInResult {
  user: AuthUserDto;
  tokens: IssuedTokens;
}

export interface SessionInfo {
  id: string;
  /** True for the session the request itself came from. */
  current: boolean;
  userAgent: string | null;
  ipAddress: string | null;
  signedInAt: Date;
  lastActiveAt: Date;
  expiresAt: Date;
}

/** A sign-in ends either in a session, or in a second step still to be done. */
export type LoginOutcome =
  | { kind: 'session'; result: SignInResult }
  | { kind: 'mfa'; mode: 'verify' | 'enroll'; mfaToken: string };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly loginGuard: LoginGuardService,
    private readonly mfa: MfaService,
    private readonly config: ConfigService,
    private readonly turnstile: TurnstileService,
  ) {}

  /** Registers a customer. Staff and admin accounts are never self-served. */
  async register(
    input: { email: string; password: string; firstName?: string; lastName?: string },
    context: SessionContext,
  ): Promise<SignInResult> {
    const passwordHash = await this.passwords.hash(input.password);

    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          email: input.email,
          passwordHash,
          firstName: input.firstName ?? null,
          lastName: input.lastName ?? null,
          role: UserRole.CUSTOMER,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }

    await this.audit.record({
      actorId: user.id,
      action: 'auth.register',
      entityType: 'user',
      entityId: user.id,
      ipAddress: context.ipAddress,
    });

    return { user: toAuthUser(user), tokens: await this.tokens.issue(user, context) };
  }

  /**
   * Signs a user in.
   *
   * Every failure returns the same message and spends comparable time, so the
   * response cannot be used to discover which email addresses are registered.
   */
  async login(
    input: { email: string; password: string; captchaToken?: string },
    context: SessionContext,
  ): Promise<LoginOutcome> {
    // Before anything else: a locked address is refused without checking the
    // password, and the answer is the same whether or not the account exists.
    await this.loginGuard.assertAllowed(input.email);

    // Once an address has started failing, a person has to prove they are one.
    // Counted per address whether or not it has an account, so this too says
    // nothing about who is registered.
    if (
      this.turnstile.enabled &&
      (await this.loginGuard.recentFailures(input.email)) >=
        this.config.get<number>('TURNSTILE_LOGIN_AFTER_FAILURES', 3)
    ) {
      await this.turnstile.assert(input.captchaToken, context.ipAddress);
    }

    const user = await this.prisma.user.findUnique({ where: { email: input.email } });

    if (!user?.passwordHash) {
      await this.passwords.wasteTime(input.password);
      await this.failed(input.email, null, context);
      throw new UnauthorizedException('Email or password is incorrect');
    }

    const valid = await this.passwords.verify(user.passwordHash, input.password);

    if (!valid) {
      await this.failed(input.email, user.id, context);
      throw new UnauthorizedException('Email or password is incorrect');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('This account has been deactivated');
    }

    // With a dashboard hostname, staff sign in there and nowhere else, and
    // customers the other way round. Anything else is answered exactly like a
    // wrong password, so it reveals nothing about which accounts are staff.
    if (!this.onRightSurface(user, context)) {
      await this.failed(input.email, user.id, context);
      throw new UnauthorizedException('Email or password is incorrect');
    }

    await this.loginGuard.clear(input.email);

    // Staff with a second step get no session from a password alone.
    const requirement = this.mfa.requirement(user);
    if (requirement !== 'none') {
      return {
        kind: 'mfa',
        mode: requirement,
        mfaToken: await this.mfa.challengeFor(user.id, requirement),
      };
    }

    return { kind: 'session', result: await this.startSession(user, context) };
  }

  /**
   * Re-confirming before a sensitive action. Same checks, and the same lock, as
   * signing in: a session left open on a shared screen is exactly when someone
   * would be guessing here.
   */
  async reauthenticate(
    userId: string,
    input: { password: string; code?: string },
    context: SessionContext,
  ): Promise<{ token: string; seconds: number }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.isActive || !isStaff(user.role)) {
      throw new UnauthorizedException('That password is not right.');
    }

    await this.loginGuard.assertAllowed(user.email);

    const valid = user.passwordHash
      ? await this.passwords.verify(user.passwordHash, input.password)
      : false;
    if (!valid) {
      await this.failed(user.email, user.id, context);
      throw new UnauthorizedException('That password is not right.');
    }

    if (this.mfa.requirement(user) === 'verify') {
      if (!input.code) {
        throw new UnauthorizedException('Enter the code from your authenticator app as well.');
      }
      await this.mfa.verify(user, input.code);
    }

    await this.loginGuard.clear(user.email);
    await this.audit.record({
      actorId: user.id,
      action: 'auth.reauthenticated',
      entityType: 'user',
      entityId: user.id,
      ipAddress: context.ipAddress,
    });

    return this.tokens.signStepUp(user.id);
  }

  /**
   * The places this account is signed in. A session is replaced each time it is
   * refreshed, so the live rows are one per device: when it was first signed in,
   * when it last did anything, and which one is the caller's own.
   */
  async listSessions(
    userId: string,
    currentRefreshToken: string | undefined,
  ): Promise<SessionInfo[]> {
    const rows = await this.prisma.refreshSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    const currentHash = currentRefreshToken ? this.passwords.hashToken(currentRefreshToken) : null;

    return rows.map((row) => ({
      id: row.id,
      current: currentHash !== null && row.tokenHash === currentHash,
      userAgent: row.userAgent,
      ipAddress: row.ipAddress,
      signedInAt: row.familyStartedAt,
      lastActiveAt: row.createdAt,
      expiresAt: row.expiresAt,
    }));
  }

  /** Signs one device out. Someone else's session is "not found", never "forbidden". */
  async revokeSession(userId: string, sessionId: string, context: SessionContext): Promise<void> {
    const done = await this.prisma.refreshSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (done.count === 0) throw new NotFoundException('That session was not found');

    await this.audit.record({
      actorId: userId,
      action: 'auth.session_revoked',
      entityType: 'user',
      entityId: userId,
      ipAddress: context.ipAddress,
    });
  }

  /** Signs out everywhere except the device being used: the answer to "was that me?". */
  async revokeOtherSessions(
    userId: string,
    currentRefreshToken: string | undefined,
    context: SessionContext,
  ): Promise<number> {
    const keep = currentRefreshToken ? this.passwords.hashToken(currentRefreshToken) : undefined;
    const done = await this.prisma.refreshSession.updateMany({
      where: { userId, revokedAt: null, ...(keep ? { NOT: { tokenHash: keep } } : {}) },
      data: { revokedAt: new Date() },
    });

    await this.audit.record({
      actorId: userId,
      action: 'auth.other_sessions_revoked',
      entityType: 'user',
      entityId: userId,
      metadata: { count: done.count },
      ipAddress: context.ipAddress,
    });

    return done.count;
  }

  /** A pass for someone who has just signed in, so the first minutes need no second prompt. */
  freshPass(userId: string): Promise<{ token: string; seconds: number }> {
    return this.tokens.signStepUp(userId);
  }

  /** Second step of a sign-in: the code from the authenticator app (or a recovery code). */
  async completeMfa(
    mfaToken: string,
    code: string,
    context: SessionContext,
  ): Promise<SignInResult> {
    const user = await this.mfa.readChallenge(mfaToken, 'verify');
    this.requireSurface(user, context);

    await this.mfa.verify(user, code);
    return this.startSession(user, context);
  }

  /** First time for an administrator: makes the secret to put in the authenticator app. */
  async beginMfaEnrolment(mfaToken: string, context: SessionContext) {
    const user = await this.mfa.readChallenge(mfaToken, 'enroll');
    this.requireSurface(user, context);

    return this.mfa.beginEnrolment(user);
  }

  /** Proves the authenticator works, switches the second step on, and signs in. */
  async finishMfaEnrolment(
    mfaToken: string,
    code: string,
    context: SessionContext,
  ): Promise<SignInResult & { recoveryCodes: string[] }> {
    const user = await this.mfa.readChallenge(mfaToken, 'enroll');
    this.requireSurface(user, context);

    const recoveryCodes = await this.mfa.completeEnrolment(user, code);
    return { ...(await this.startSession(user, context)), recoveryCodes };
  }

  private async startSession(user: User, context: SessionContext): Promise<SignInResult> {
    const tokens = await this.tokens.issue(user, context);

    if (isStaff(user.role)) {
      await this.audit.record({
        actorId: user.id,
        action: 'auth.staff_signed_in',
        entityType: 'user',
        entityId: user.id,
        ipAddress: context.ipAddress,
      });
    }

    return { user: toAuthUser(user), tokens };
  }

  private onRightSurface(user: Pick<User, 'role'>, context: SessionContext): boolean {
    if (!this.config.get<string>('ADMIN_HOST')) return true;
    return isStaff(user.role) === Boolean(context.admin);
  }

  private requireSurface(user: Pick<User, 'role'>, context: SessionContext): void {
    if (!this.onRightSurface(user, context)) {
      throw new UnauthorizedException('That sign-in has timed out. Please start again.');
    }
  }

  /**
   * A wrong password. Counted against the address, and written to the audit
   * log so a pattern is visible: who was targeted (when the account exists),
   * from where, and when the address got locked. The password is never kept.
   */
  private async failed(email: string, userId: string | null, context: SessionContext) {
    const { failures, locked } = await this.loginGuard.recordFailure(email);

    await this.audit.record({
      actorId: userId,
      action: locked ? 'security.account_locked' : 'security.login_failed',
      entityType: 'user',
      entityId: userId,
      // An unknown address is not written down: nothing here should become a
      // list of what strangers typed into a form.
      metadata: { known: userId !== null, failures },
      ipAddress: context.ipAddress,
    });

    if (locked)
      this.logger.warn(
        `Sign-in locked after ${failures} failures (account known: ${userId !== null})`,
      );
  }

  async refresh(refreshToken: string, context: SessionContext): Promise<SignInResult> {
    const tokens = await this.tokens.rotate(refreshToken, context);
    const payload = decodeSubject(tokens.accessToken);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: payload } });

    return { user: toAuthUser(user), tokens };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) await this.tokens.revoke(refreshToken);
  }

  async currentUser(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return toAuthUser(user);
  }

  /**
   * The customer's own name and phone. An empty value clears it. The audit
   * log records which fields changed, never what to: it is not a second copy
   * of personal data.
   */
  async updateProfile(
    userId: string,
    input: { firstName?: string; lastName?: string; phone?: string },
    context: SessionContext,
  ): Promise<AuthUserDto> {
    const before = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });

    const next = {
      firstName: input.firstName === undefined ? before.firstName : input.firstName || null,
      lastName: input.lastName === undefined ? before.lastName : input.lastName || null,
      // Stored as the ten digits, like an address's, whatever was typed.
      phone:
        input.phone === undefined
          ? before.phone
          : input.phone.replace(/[^0-9]/g, '').slice(-10) || null,
    };

    const changed = (Object.keys(next) as Array<keyof typeof next>).filter(
      (field) => next[field] !== before[field],
    );
    if (changed.length === 0) return toAuthUser(before);

    const user = await this.prisma.user.update({ where: { id: userId }, data: next });

    await this.audit.record({
      actorId: userId,
      action: 'user.profile_updated',
      entityType: 'user',
      entityId: userId,
      metadata: { fields: changed },
      ipAddress: context.ipAddress,
    });

    return toAuthUser(user);
  }

  /**
   * Changes the password of a signed-in user who knows the current one.
   *
   * Every session is revoked, as after a reset — the point of changing a
   * password is often to shut someone else out — and a fresh one is issued
   * for the device that made the change, so the person doing it stays in.
   * Any reset link still outstanding is retired too.
   */
  async changePassword(
    userId: string,
    input: { currentPassword: string; newPassword: string },
    context: SessionContext,
  ): Promise<SignInResult> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });

    if (!user.passwordHash) {
      throw new BadRequestException('This account has no password yet. Use "Forgot password".');
    }

    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      // 400, not 401: the session is fine, the field is wrong, and a 401
      // would make the browser treat it as signed out.
      throw new BadRequestException('Your current password is incorrect');
    }

    if (input.newPassword === input.currentPassword) {
      throw new BadRequestException('Choose a new password, different from the current one');
    }

    const passwordHash = await this.passwords.hash(input.newPassword);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      }),
      // A pending email change too: whoever asked for it may be who this
      // password change is meant to shut out.
      this.prisma.emailChangeToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      }),
    ]);

    await this.audit.record({
      actorId: userId,
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: userId,
      ipAddress: context.ipAddress,
    });

    return { user: toAuthUser(user), tokens: await this.tokens.issue(user, context) };
  }

  /**
   * Starts a change of sign-in email. Nothing about the account changes yet:
   * the new address has to follow the link first, so a typo cannot hand the
   * account to a stranger or lock its owner out.
   *
   * Needs the password, so a session left open on someone else's screen
   * cannot be used to take the account over.
   */
  async requestEmailChange(
    userId: string,
    input: { newEmail: string; currentPassword: string },
    context: SessionContext,
  ): Promise<{ token: string; currentEmail: string }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });

    if (!user.passwordHash) {
      throw new BadRequestException('This account has no password yet. Use "Forgot password".');
    }
    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      throw new BadRequestException('Your current password is incorrect');
    }
    if (input.newEmail === user.email.toLowerCase()) {
      throw new BadRequestException('That is already your email address');
    }

    // Registration says the same, so this reveals nothing new.
    const taken = await this.prisma.user.findUnique({ where: { email: input.newEmail } });
    if (taken) throw new ConflictException('An account with this email already exists');

    const { token, tokenHash } = this.passwords.createOpaqueToken();
    const now = new Date();

    // One live link at a time: asking again retires the old one.
    await this.prisma.$transaction([
      this.prisma.emailChangeToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.emailChangeToken.create({
        data: {
          userId,
          newEmail: input.newEmail,
          tokenHash,
          expiresAt: new Date(now.getTime() + EMAIL_CHANGE_TTL_MS),
        },
      }),
    ]);

    await this.audit.record({
      actorId: userId,
      action: 'auth.email_change_requested',
      entityType: 'user',
      entityId: userId,
      ipAddress: context.ipAddress,
    });

    return { token, currentEmail: user.email };
  }

  /**
   * Moves the account to the address that followed the link. Every session
   * and outstanding reset link goes with the old address.
   */
  async confirmEmailChange(
    token: string,
    context: SessionContext,
  ): Promise<{ oldEmail: string; newEmail: string }> {
    const invalid = () =>
      new BadRequestException('This link has already been used or has expired.');

    const record = await this.prisma.emailChangeToken.findUnique({
      where: { tokenHash: this.passwords.hashToken(token) },
      include: { user: true },
    });
    const now = new Date();

    if (!record || record.usedAt || record.expiresAt <= now || !record.user.isActive) {
      throw invalid();
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        // Claimed first, so two presses of the button cannot both apply it.
        const claimed = await tx.emailChangeToken.updateMany({
          where: { id: record.id, usedAt: null },
          data: { usedAt: now },
        });
        if (claimed.count === 0) throw invalid();

        await tx.user.update({
          where: { id: record.userId },
          data: { email: record.newEmail, emailVerifiedAt: now },
        });
        await tx.refreshSession.updateMany({
          where: { userId: record.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.passwordResetToken.updateMany({
          where: { userId: record.userId, usedAt: null },
          data: { usedAt: now },
        });
      });
    } catch (error) {
      // Somebody else registered the address while the link sat in the inbox.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }

    await this.audit.record({
      actorId: record.userId,
      action: 'auth.email_changed',
      entityType: 'user',
      entityId: record.userId,
      ipAddress: context.ipAddress,
    });

    return { oldEmail: record.user.email, newEmail: record.newEmail };
  }

  /**
   * Starts password recovery.
   *
   * Always resolves the same way, whether or not the address is registered —
   * the caller is told "if that address exists, we have sent a link".
   * Returns the token only so the controller can hand it to the mailer; it is
   * never part of the HTTP response.
   */
  async requestPasswordReset(
    email: string,
    context: SessionContext,
  ): Promise<{ token: string; userId: string } | null> {
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user?.isActive) return null;

    const { token, tokenHash } = this.passwords.createOpaqueToken();

    // A stranger can fill someone's inbox with reset emails from many places
    // at once. Past a few an hour, further requests are quietly ignored; the
    // answer to the caller does not change, so it reveals nothing.
    //
    // Counting and then issuing is two steps, so requests that arrive together
    // would all see the same count and all be let through. The lock makes them
    // take turns, per account; it is released when the transaction ends.
    const issued = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;

      const recent = await tx.passwordResetToken.count({
        where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } },
      });
      if (recent >= MAX_RESET_EMAILS_PER_HOUR) return false;

      // One live link at a time: issuing a new one retires the old.
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        },
      });

      return true;
    });

    if (!issued) return null;

    await this.audit.record({
      actorId: user.id,
      action: 'auth.password_reset_requested',
      entityType: 'user',
      entityId: user.id,
      ipAddress: context.ipAddress,
    });

    return { token, userId: user.id };
  }

  /**
   * Completes password recovery and signs every session out, so a stolen
   * session cannot survive the password change that was meant to stop it.
   */
  async resetPassword(token: string, newPassword: string, context: SessionContext): Promise<void> {
    const tokenHash = this.passwords.hashToken(token);

    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('This reset link is invalid or has expired');
    }

    const passwordHash = await this.passwords.hash(newPassword);

    await this.prisma.$transaction(async (tx) => {
      // The check above can be passed by two requests at once. Claiming the
      // token in the same statement that tests it lets only one of them
      // through, so a link really is good for a single use.
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });

      if (claimed.count !== 1) {
        throw new UnauthorizedException('This reset link is invalid or has expired');
      }

      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await tx.refreshSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.emailChangeToken.updateMany({
        where: { userId: record.userId, usedAt: null },
        data: { usedAt: new Date() },
      });
    });

    // Proving the mailbox is theirs also lifts a lock on the address.
    await this.loginGuard.clear(record.user.email);

    await this.audit.record({
      actorId: record.userId,
      action: 'auth.password_reset_completed',
      entityType: 'user',
      entityId: record.userId,
      ipAddress: context.ipAddress,
    });
  }
}

function toAuthUser(user: User): AuthUserDto {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
  };
}

/** Reads `sub` from a token this service has just signed itself. */
function decodeSubject(accessToken: string): string {
  const segment = accessToken.split('.')[1];
  if (!segment) throw new UnauthorizedException('Session expired');

  const payload = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as {
    sub?: string;
  };

  if (!payload.sub) throw new UnauthorizedException('Session expired');
  return payload.sub;
}

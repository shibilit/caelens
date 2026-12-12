import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, UserRole, type User } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUserDto } from './dto/auth-response.dto';
import { PasswordService } from './password.service';
import { TokenService, type IssuedTokens, type SessionContext } from './token.service';

/** How long a password-reset link stays usable. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** How long the link that moves an account to a new email stays usable. */
export const EMAIL_CHANGE_TTL_MS = 60 * 60 * 1000;

export interface SignInResult {
  user: AuthUserDto;
  tokens: IssuedTokens;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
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
    input: { email: string; password: string },
    context: SessionContext,
  ): Promise<SignInResult> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });

    if (!user?.passwordHash) {
      await this.passwords.wasteTime(input.password);
      throw new UnauthorizedException('Email or password is incorrect');
    }

    const valid = await this.passwords.verify(user.passwordHash, input.password);

    if (!valid) {
      throw new UnauthorizedException('Email or password is incorrect');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('This account has been deactivated');
    }

    return { user: toAuthUser(user), tokens: await this.tokens.issue(user, context) };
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

    // One live link at a time: issuing a new one retires the old.
    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const { token, tokenHash } = this.passwords.createOpaqueToken();

    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    });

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

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.refreshSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.emailChangeToken.updateMany({
        where: { userId: record.userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
    ]);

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

import { ConflictException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Prisma, UserRole, type User } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUserDto } from './dto/auth-response.dto';
import { PasswordService } from './password.service';
import { TokenService, type IssuedTokens, type SessionContext } from './token.service';

/** How long a password-reset link stays usable. */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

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

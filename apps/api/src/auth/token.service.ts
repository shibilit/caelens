import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@caelens/database';

import type { AccessTokenPayload, RefreshTokenPayload } from '../common/types/authenticated-user';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordService } from './password.service';

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface SessionContext {
  userAgent?: string | null;
  ipAddress?: string | null;
}

@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  /** Starts a new session: one access token and one refresh family. */
  async issue(user: User, context: SessionContext): Promise<IssuedTokens> {
    const session = await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        // Replaced immediately below; the row must exist first so its id can
        // be embedded in the token it will store.
        tokenHash: `pending:${user.id}:${Date.now()}:${Math.random()}`,
        expiresAt: this.refreshExpiry(),
        userAgent: context.userAgent?.slice(0, 400) ?? null,
        ipAddress: context.ipAddress?.slice(0, 64) ?? null,
      },
    });

    return this.signForSession(user, session.id, session.expiresAt);
  }

  /**
   * Rotates a refresh token.
   *
   * A token that has already been rotated, or one that was revoked, has been
   * replayed — which means it leaked. Every session belonging to that user is
   * revoked, so the attacker and the victim are both signed out.
   */
  async rotate(refreshToken: string, context: SessionContext): Promise<IssuedTokens> {
    let payload: RefreshTokenPayload;

    try {
      payload = await this.jwt.verifyAsync<RefreshTokenPayload>(refreshToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Session expired');
    }

    const session = await this.prisma.refreshSession.findUnique({
      where: { id: payload.sid },
      include: { user: true },
    });

    if (!session || session.userId !== payload.sub) {
      throw new UnauthorizedException('Session expired');
    }

    if (session.revokedAt || session.replacedById) {
      this.logger.warn(`Refresh token replay detected for user ${session.userId}`);
      await this.revokeAllForUser(session.userId);
      throw new UnauthorizedException('Session expired');
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Session expired');
    }

    if (!this.passwords.matchesToken(refreshToken, session.tokenHash)) {
      // Valid signature and a live session, but not the token we stored.
      await this.revokeAllForUser(session.userId);
      throw new UnauthorizedException('Session expired');
    }

    if (!session.user.isActive) {
      await this.revokeAllForUser(session.userId);
      throw new UnauthorizedException('This account is no longer active');
    }

    const successor = await this.prisma.refreshSession.create({
      data: {
        userId: session.userId,
        tokenHash: `pending:${session.userId}:${Date.now()}:${Math.random()}`,
        expiresAt: this.refreshExpiry(),
        userAgent: context.userAgent?.slice(0, 400) ?? session.userAgent,
        ipAddress: context.ipAddress?.slice(0, 64) ?? session.ipAddress,
      },
    });

    await this.prisma.refreshSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), replacedById: successor.id },
    });

    return this.signForSession(session.user, successor.id, successor.expiresAt);
  }

  /** Ends one session. Unknown or already-revoked tokens are a no-op. */
  async revoke(refreshToken: string): Promise<void> {
    try {
      const payload = await this.jwt.verifyAsync<RefreshTokenPayload>(refreshToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        algorithms: ['HS256'],
      });

      await this.prisma.refreshSession.updateMany({
        where: { id: payload.sid, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch {
      // Signing out with a token the server cannot read still signs you out.
    }
  }

  /** Ends every session for a user: password change, reset, or token replay. */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async signForSession(
    user: Pick<User, 'id' | 'email' | 'role'>,
    sessionId: string,
    expiresAt: Date,
  ): Promise<IssuedTokens> {
    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwt.signAsync(accessPayload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      // Seconds, not a duration string: @nestjs/jwt types the string form as a
      // narrow template literal, and seconds are unambiguous anyway.
      expiresIn: Math.floor(parseDuration(this.config.get<string>('JWT_ACCESS_TTL', '15m')) / 1000),
    });

    const refreshPayload: RefreshTokenPayload = { sub: user.id, sid: sessionId };

    const refreshToken = await this.jwt.signAsync(refreshPayload, {
      secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: Math.floor(
        parseDuration(this.config.get<string>('JWT_REFRESH_TTL', '30d')) / 1000,
      ),
    });

    await this.prisma.refreshSession.update({
      where: { id: sessionId },
      data: { tokenHash: this.passwords.hashToken(refreshToken) },
    });

    return { accessToken, refreshToken, refreshExpiresAt: expiresAt };
  }

  private refreshExpiry(): Date {
    const ttl = this.config.get<string>('JWT_REFRESH_TTL', '30d');
    return new Date(Date.now() + parseDuration(ttl));
  }
}

/** Parses `30d`, `15m`, `90s`, `12h` into milliseconds. */
export function parseDuration(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());

  if (!match) {
    throw new Error(`Unsupported duration: ${value}. Use a form like 15m, 12h or 30d.`);
  }

  const amount = Number(match[1]);
  const unit = match[2] as 's' | 'm' | 'h' | 'd';
  const multipliers = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const;

  return amount * multipliers[unit];
}

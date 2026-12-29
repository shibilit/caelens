import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

import { RECENT_AUTH_KEY, STEP_UP_AUDIENCE } from '../decorators/recent-auth.decorator';
import { ADMIN_STEPUP_COOKIE } from '../http/admin-surface';
import { readCookie } from '../http/cookies';
import type { AuthenticatedUser } from '../types/authenticated-user';

/**
 * Refuses a marked action unless the signed-in person re-confirmed themselves a
 * few minutes ago. Runs after sign-in and role checks, so it only ever sees
 * someone who is already staff.
 *
 * The answer carries the code REAUTH_REQUIRED, which the dashboard recognises: it
 * asks for the password, then repeats the action, so the person never loses what
 * they were doing.
 */
@Injectable()
export class RecentAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const marked = this.reflector.getAllAndOverride<boolean>(RECENT_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!marked || !this.enabled()) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const who = await this.holder(readCookie(request, ADMIN_STEPUP_COOKIE));

    if (!request.user || who !== request.user.id) {
      throw new ForbiddenException({
        message: 'Please confirm it is you to continue.',
        error: 'REAUTH_REQUIRED',
      });
    }

    return true;
  }

  private enabled(): boolean {
    const setting = this.config.get<string>('STEP_UP_REQUIRED');
    if (setting === 'true') return true;
    if (setting === 'false') return false;
    return Boolean(this.config.get<string>('ADMIN_HOST'));
  }

  /** Whose pass this is, or null when it is missing, expired, forged or not a pass. */
  private async holder(token: string | undefined): Promise<string | null> {
    if (!token) return null;

    try {
      const payload = await this.jwt.verifyAsync<{ sub?: string }>(token, {
        // Not the access secret, and a different audience: a session token is
        // never a pass, and a pass is never a session.
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        audience: STEP_UP_AUDIENCE,
        algorithms: ['HS256'],
      });
      return payload.sub ?? null;
    } catch {
      return null;
    }
  }
}

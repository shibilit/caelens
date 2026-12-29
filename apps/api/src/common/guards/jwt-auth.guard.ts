import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { ADMIN_ACCESS_COOKIE, isAdminRequest } from '../http/admin-surface';
import { readCookie } from '../http/cookies';
import type { AccessTokenPayload, AuthenticatedUser } from '../types/authenticated-user';

/**
 * Verifies the access token on every request that is not marked `@Public`.
 *
 * The token is read from the `caelens_access` cookie first and from the
 * Authorization header second, so browsers never have to put it in JavaScript
 * while API clients can still use a bearer token.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const adminHost = this.config.get<string>('ADMIN_HOST') || undefined;
    const onAdminHost = isAdminRequest(request, adminHost);

    // The dashboard's routes exist only on its own hostname. Anywhere else they
    // answer as if they were never there, before anything is asked of the caller:
    // not 401, which would confirm they exist, and not 403.
    if (adminHost && !onAdminHost) {
      const staffOnly = this.reflector.getAllAndOverride<unknown[] | undefined>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (staffOnly && staffOnly.length > 0) throw new NotFoundException();
    }

    const token = extractToken(request, onAdminHost);

    // A public route still learns who is calling, when a valid token happens
    // to be attached. Guest checkout needs exactly this: the same endpoint
    // serves a signed-in customer and a stranger, and only the signed-in one
    // gets their order filed against their account. An anonymous request
    // carries no token, so this costs nothing in the common case.
    if (isPublic) {
      if (token) {
        const payload = await this.verify(token);
        if (payload) {
          request.user = { id: payload.sub, email: payload.email, role: payload.role };
        }
      }

      return true;
    }

    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        algorithms: ['HS256'],
      });
    } catch {
      // Expired and tampered tokens are the same to the client: try again.
      throw new UnauthorizedException('Session expired');
    }

    request.user = { id: payload.sub, email: payload.email, role: payload.role };
    return true;
  }

  /** Verifies a token, answering null rather than throwing. */
  private async verify(token: string): Promise<AccessTokenPayload | null> {
    try {
      return await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        algorithms: ['HS256'],
      });
    } catch {
      return null;
    }
  }
}

export const ACCESS_COOKIE = 'caelens_access';
export const REFRESH_COOKIE = 'caelens_refresh';

function extractToken(request: Request, adminSurface: boolean): string | undefined {
  // On the dashboard's own hostname only its own cookie counts, and on every
  // other host only the customer's: a session from one is never read on the other.
  const fromCookie = readCookie(request, adminSurface ? ADMIN_ACCESS_COOKIE : ACCESS_COOKIE);
  if (fromCookie) return fromCookie;

  const header = request.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice('Bearer '.length).trim();

  return undefined;
}

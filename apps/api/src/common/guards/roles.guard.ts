import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@caelens/database';

import { PrismaService } from '../../prisma/prisma.service';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { AuthenticatedUser } from '../types/authenticated-user';

/**
 * Enforces @Roles. Runs after JwtAuthGuard, so a request without a user here
 * means the route was left public by mistake — it is refused rather than
 * allowed through.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user || !required.includes(user.role)) {
      throw new ForbiddenException('You do not have access to this resource');
    }

    // The role in the token was true when it was issued, up to fifteen minutes
    // ago. For the dashboard that is too long: someone removed from staff, or
    // whose account was switched off, must lose access at once. So the people
    // behind protected routes are looked up as they ask.
    const current = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { role: true, isActive: true },
    });

    if (!current?.isActive || !required.includes(current.role)) {
      throw new ForbiddenException('You do not have access to this resource');
    }

    return true;
  }
}

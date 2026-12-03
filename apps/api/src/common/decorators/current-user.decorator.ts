import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { AuthenticatedUser } from '../types/authenticated-user';

/** Injects the authenticated user that JwtAuthGuard attached to the request. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();

    if (!request.user) {
      // Reaching here means a controller asked for the user on a @Public route.
      throw new Error('CurrentUser used on a route that does not require authentication');
    }

    return request.user;
  },
);

/**
 * Injects the authenticated user, or null.
 *
 * For routes that serve both a signed-in customer and a guest — checkout,
 * order tracking — where who is calling changes what is recorded but not
 * whether the request is allowed.
 */
export const OptionalUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser | null => {
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    return request.user ?? null;
  },
);

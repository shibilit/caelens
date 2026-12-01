import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'caelens:isPublic';

/**
 * Marks a route as reachable without a session.
 *
 * Authentication is on by default across the API — a route is only open if it
 * says so here, so forgetting a guard cannot quietly expose an endpoint.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

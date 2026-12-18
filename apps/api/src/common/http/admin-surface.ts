import type { Request } from 'express';

/**
 * The dashboard has its own hostname (ADMIN_HOST), apart from the shop's. These
 * helpers say which of the two a request arrived on, so the two can follow
 * different rules: separate session cookies, staff-only sign-in on one and
 * customers-only on the other, and dashboard routes that simply do not exist
 * on the public side.
 *
 * Nginx sets X-Forwarded-Host from the Host header the visitor used, and
 * overwrites anything the visitor sent, so `request.hostname` (which Express
 * reads from it when a proxy is trusted) is what the visitor actually asked for.
 * Where ADMIN_HOST is not set, none of this applies and everything behaves as
 * it always has, which keeps local development on one address.
 */

export const ADMIN_ACCESS_COOKIE = 'caelens_admin_access';
export const ADMIN_REFRESH_COOKIE = 'caelens_admin_refresh';
/** The short-lived pass that proves the person confirmed themselves recently. */
export const ADMIN_STEPUP_COOKIE = 'caelens_admin_stepup';

export function isAdminRequest(request: Request, adminHost: string | undefined): boolean {
  return Boolean(adminHost) && request.hostname.toLowerCase() === adminHost;
}

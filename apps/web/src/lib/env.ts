/**
 * Environment access for the web app.
 *
 * `NEXT_PUBLIC_*` values are inlined into the browser bundle, so only
 * non-sensitive values belong there. Server-only values are read lazily and
 * must never be imported into a client component.
 */

const DEFAULT_API_URL = 'http://localhost:3001/api/v1';

/**
 * The API address in development when none is configured: the same host the
 * page was opened at, on the API's port. Session cookies belong to a host, so
 * a page at 127.0.0.1 that called localhost would never receive them and
 * nobody could stay signed in.
 */
export function devApiUrl(hostname: string): string {
  return `http://${hostname}:3001/api/v1`;
}

/** API base URL usable from the browser. */
export const publicApiUrl =
  process.env.NEXT_PUBLIC_API_URL ??
  (typeof window !== 'undefined' ? devApiUrl(window.location.hostname) : DEFAULT_API_URL);

/** Canonical site URL, used for metadata and absolute links. */
export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

/**
 * API base URL used from server components and route handlers. In production
 * this can point at an internal address that is not publicly routable.
 */
export function getServerApiUrl(): string {
  return process.env.API_INTERNAL_URL ?? publicApiUrl;
}

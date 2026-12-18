import 'server-only';

import { cookies, headers } from 'next/headers';

import { getServerApiUrl } from '@/lib/env';

export type UserRole = 'CUSTOMER' | 'STAFF' | 'ADMIN';

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
  firstName: string | null;
  lastName: string | null;
  /** Ten digits, when the customer has given one. */
  phone: string | null;
}

/**
 * Reads the signed-in user for a server render.
 *
 * The API is the only thing that can verify a session, so this forwards the
 * request's cookies to `/auth/me` rather than trying to decode the token here.
 * A page that needs authority must call this; middleware only improves the
 * redirect experience and is never the security boundary.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const header = cookieStore.toString();

  if (!header) return null;

  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}/auth/me`, {
      headers: { cookie: header, accept: 'application/json', ...(await visitorHost()) },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) return null;
    return (await response.json()) as SessionUser;
  } catch {
    // A sign-in page must still render when the API is down.
    return null;
  }
}

/**
 * The hostname the visitor used. The API tells the shop and the dashboard apart
 * by it, and this call reaches it from inside the private network, where its own
 * name would otherwise be all it saw. Only this server can send it: the API is
 * not reachable from outside except through Nginx, which overwrites the header.
 */
async function visitorHost(): Promise<Record<string, string>> {
  const host = (await headers()).get('host');
  return host ? { 'x-forwarded-host': host } : {};
}

/** True when the role may open the admin dashboard. */
export function canUseAdmin(role: UserRole | undefined): boolean {
  return role === 'ADMIN' || role === 'STAFF';
}

/** Calls the API from a server component with the caller's cookies attached. */
export async function apiGetAsUser<T>(path: string): Promise<T | null> {
  const cookieStore = await cookies();

  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}${path}`, {
      headers: {
        cookie: cookieStore.toString(),
        accept: 'application/json',
        ...(await visitorHost()),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

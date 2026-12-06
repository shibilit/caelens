import { NextResponse, type NextRequest } from 'next/server';

import { buildCsp } from '@/lib/csp';
import { devApiUrl } from '@/lib/env';

const ACCESS_COOKIE = 'caelens_access';

/**
 * Runs before every page.
 *
 * Next 16 renamed this file convention from `middleware` to `proxy`.
 *
 * Two jobs:
 *
 * 1. The Content-Security-Policy. A fresh nonce per request goes into the
 *    policy, and Next.js reads it back from the request header to stamp its
 *    own scripts. Pages must therefore render per request — see the root
 *    layout — since a page built ahead of time has no request to take a
 *    nonce from.
 *
 * 2. An early redirect for pages that need a session. It only checks that a
 *    session cookie is present — a proxy cannot verify a signature without
 *    the secret, and should not try. Every protected page re-checks with the
 *    API and is the real boundary; this exists so a signed-out visitor lands
 *    on the sign-in page instead of watching a page render and then bounce.
 */
export function proxy(request: NextRequest) {
  const redirect = signInRedirect(request);
  if (redirect) return redirect;

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const csp = buildCsp({
    nonce,
    // With no API configured, development calls the API on the host the page
    // was opened at (see devApiUrl), so the policy must allow that address.
    apiUrl:
      process.env.NEXT_PUBLIC_API_URL ?? (isDev ? devApiUrl(requestHostname(request)) : undefined),
    mediaUrl: process.env.NEXT_PUBLIC_MEDIA_BASE_URL,
    isDev,
    isProduction: process.env.NEXT_PUBLIC_APP_ENV === 'production',
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

/** The host the visitor typed, without the port. `nextUrl` reports the server's own. */
function requestHostname(request: NextRequest): string {
  const host = request.headers.get('host') ?? request.nextUrl.host;
  return host.replace(/:\d+$/, '');
}

function signInRedirect(request: NextRequest): NextResponse | null {
  const { pathname, search } = request.nextUrl;

  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
  const isAccount = pathname === '/account' || pathname.startsWith('/account/');
  if (!isAdmin && !isAccount) return null;

  if (request.cookies.get(ACCESS_COOKIE)?.value) return null;

  const signInPath = isAdmin ? '/admin/login' : '/login';

  // The sign-in pages themselves must stay reachable.
  if (pathname === signInPath) return null;

  const url = request.nextUrl.clone();
  url.pathname = signInPath;
  url.search = '';
  url.searchParams.set('next', `${pathname}${search}`);

  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Every page. Not the files a page loads — built scripts and styles,
    // optimised images, uploads and the public folder's images, icons and
    // fallbacks — which are not documents and need no policy of their own.
    '/((?!_next/static|_next/image|uploads/|images/|icons/|fallback/|favicon.ico|robots.txt|sitemap.xml).*)',
  ],
};

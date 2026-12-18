import { NextResponse, type NextRequest } from 'next/server';

import { buildCsp } from '@/lib/csp';
import { devApiUrl } from '@/lib/env';

const ACCESS_COOKIES = ['caelens_access', 'caelens_admin_access'];

const COMING_SOON_PATH = '/coming-soon';

/** What still works before the shop opens: the dashboard, and getting back into it. */
const OPEN_BEFORE_LAUNCH = ['/admin', '/forgot-password', '/reset-password'];

/**
 * Runs before every page.
 *
 * Next 16 renamed this file convention from `middleware` to `proxy`.
 *
 * Three jobs:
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
 *
 * 3. The coming-soon page. While COMING_SOON is `true` it is all a visitor can
 *    see: `/` shows it and every other storefront address leads to `/`. It is
 *    read per request, so changing it needs a restart, not a rebuild.
 */
export function proxy(request: NextRequest) {
  const comingSoon = process.env.COMING_SOON === 'true';
  const { pathname } = request.nextUrl;

  // The page's own address is never shown, and neither is a storefront one
  // before launch.
  const elsewhere =
    pathname === COMING_SOON_PATH ||
    (comingSoon && pathname !== '/' && !openBeforeLaunch(pathname));
  if (elsewhere) return NextResponse.redirect(new URL('/', publicOrigin(request)));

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
    turnstile: Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const init = { request: { headers: requestHeaders } };
  const response =
    comingSoon && pathname === '/'
      ? NextResponse.rewrite(new URL(COMING_SOON_PATH, request.url), init)
      : NextResponse.next(init);
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

function openBeforeLaunch(pathname: string): boolean {
  return OPEN_BEFORE_LAUNCH.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * The address the visitor used. Behind a host's load balancer `request.url`
 * names the server itself, which is no place to redirect a browser to.
 */
function publicOrigin(request: NextRequest): string {
  const host = request.headers.get('host') ?? request.nextUrl.host;
  const protocol =
    request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '');
  return `${protocol}://${host}`;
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

  if (ACCESS_COOKIES.some((name) => request.cookies.get(name)?.value)) return null;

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

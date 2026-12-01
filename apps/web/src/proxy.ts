import { NextResponse, type NextRequest } from 'next/server';

const ACCESS_COOKIE = 'caelens_access';

/**
 * Early redirect for pages that need a session.
 *
 * Next 16 renamed this file convention from `middleware` to `proxy`.
 *
 * It only checks that a session cookie is present — a proxy cannot verify a
 * signature without the secret, and should not try. Every protected page
 * re-checks with the API and is the real boundary; this exists so a signed-out
 * visitor lands on the sign-in page instead of watching a page render and
 * then bounce.
 */
export function proxy(request: NextRequest) {
  const hasSession = Boolean(request.cookies.get(ACCESS_COOKIE)?.value);
  const { pathname, search } = request.nextUrl;

  if (hasSession) return NextResponse.next();

  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
  const signInPath = isAdmin ? '/admin/login' : '/login';

  // The sign-in pages themselves must stay reachable.
  if (pathname === signInPath) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = signInPath;
  url.search = '';
  url.searchParams.set('next', `${pathname}${search}`);

  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/account/:path*', '/admin/:path*'],
};

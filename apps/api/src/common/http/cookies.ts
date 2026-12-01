import type { Request } from 'express';

/**
 * Express types `Request['cookies']` as `any`, which spreads untyped values
 * through everything that touches a cookie. Casting through `unknown` to a
 * precise shape keeps that `any` out of the rest of the codebase.
 */
interface RequestWithCookies {
  cookies?: Record<string, string | undefined>;
}

export function readCookie(request: Request, name: string): string | undefined {
  return (request as unknown as RequestWithCookies).cookies?.[name];
}

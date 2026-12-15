import type { NextFunction, Request, Response } from 'express';
import { isIP } from 'node:net';

/**
 * Makes `request.ip` the address a trusted proxy reports for the visitor.
 *
 * Express works the address out from how many proxies are in front. That is
 * right only if the count is. When the proxy in front (Cloudflare, say) states
 * the visitor's address in a header of its own, reading that is exact — but
 * only if every request really does pass through that proxy, because anyone
 * who can reach the API directly could send the header themselves. So this
 * runs only when `CLIENT_IP_HEADER` is set, and a value that is not an address
 * is ignored rather than trusted.
 */
export function clientIpFromHeader(headerName: string) {
  const name = headerName.toLowerCase();

  return (request: Request, _response: Response, next: NextFunction): void => {
    const raw = request.headers[name];
    const first = (Array.isArray(raw) ? raw[0] : raw)?.split(',')[0]?.trim();

    if (first && isIP(first) !== 0) {
      // `ip` is a getter on Express's request; an own property shadows it.
      Object.defineProperty(request, 'ip', { value: first, configurable: true, enumerable: true });
    }

    next();
  };
}

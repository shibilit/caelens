import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';

/** What an incoming id must look like to be trusted and echoed. */
const ACCEPTABLE = /^[A-Za-z0-9._-]{8,128}$/;

export type RequestWithId = Request & { requestId?: string };

/**
 * Gives every request an id, and hands it back in the response.
 *
 * The point is the one conversation everyone in support eventually has: a
 * customer says checkout failed, and somebody needs to find that one failure
 * among thousands of log lines. With the id in the error body and in the log,
 * that is a search rather than a guess.
 *
 * An id arriving from a proxy or load balancer is reused so a request can be
 * followed across hops — but only if it looks like an id. Echoing arbitrary
 * header text into logs is how log injection happens.
 */
export function requestId(request: RequestWithId, response: Response, next: NextFunction): void {
  const incoming = request.header(REQUEST_ID_HEADER);
  const id = incoming && ACCEPTABLE.test(incoming) ? incoming : randomUUID();

  request.requestId = id;
  response.setHeader(REQUEST_ID_HEADER, id);
  next();
}

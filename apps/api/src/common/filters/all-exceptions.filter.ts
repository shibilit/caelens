import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiErrorBody } from '@caelens/shared';
import type { Response } from 'express';

import type { Alerts } from '../observability/alerts';
import type { RequestWithId } from '../observability/request-id';

/**
 * Converts every thrown error into the shared ApiErrorBody envelope.
 *
 * Internal error details are logged server-side but never returned to the
 * client, so stack traces and database messages cannot leak through the API.
 * The request id goes both into the body and into the log line, which is
 * what connects a customer's "it broke" to the stack trace that explains it.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly alerts?: Alerts) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<RequestWithId>();
    const response = ctx.getResponse<Response>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    let message = 'Internal server error';
    let code = 'INTERNAL_ERROR';
    let details: ApiErrorBody['details'];
    let adjustments: unknown[] | undefined;

    if (isHttpException) {
      const payload = exception.getResponse();

      if (typeof payload === 'string') {
        message = payload;
      } else if (payload && typeof payload === 'object') {
        const body = payload as {
          message?: string | string[];
          error?: string;
          adjustments?: unknown;
        };
        message = Array.isArray(body.message) ? body.message.join('; ') : (body.message ?? message);
        code = (body.error ?? code).toUpperCase().replace(/\s+/g, '_');

        if (Array.isArray(body.message)) {
          details = { _errors: body.message };
        }

        // A checkout conflict carries what changed, and the storefront needs
        // it to re-price the bag. Passed through deliberately — it is built by
        // our own code, never from an internal error.
        if (Array.isArray(body.adjustments)) {
          adjustments = body.adjustments;
        }
      }
    }

    const errorBody: ApiErrorBody = {
      statusCode: status,
      code,
      message,
      ...(details ? { details } : {}),
      ...(adjustments ? { adjustments } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
      ...(request.requestId ? { requestId: request.requestId } : {}),
    };

    const tag = request.requestId ? ` [${request.requestId}]` : '';

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.url} -> ${status}${tag}`,
        exception instanceof Error ? exception.stack : String(exception),
      );

      this.alerts?.serverError({
        method: request.method,
        path: request.url,
        status,
        requestId: request.requestId,
      });
    } else {
      this.logger.warn(`${request.method} ${request.url} -> ${status}${tag}: ${message}`);
    }

    response.status(status).json(errorBody);
  }
}

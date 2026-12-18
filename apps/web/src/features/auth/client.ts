'use client';

import { markFields, useFieldErrors } from '@/components/ui/field-errors';
import { apiBase } from '@/lib/env';
import { readErrors } from '@/lib/form-errors';

export interface ApiFieldErrors {
  [field: string]: string[];
}

export class AuthRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fieldErrors?: ApiFieldErrors,
    /** The API's name for what went wrong, e.g. CAPTCHA_REQUIRED. */
    readonly code?: string,
  ) {
    super(message);
    this.name = 'AuthRequestError';
  }
}

/**
 * Calls an auth endpoint from the browser.
 *
 * `credentials: 'include'` is essential: the session lives in httpOnly cookies
 * the API sets, which JavaScript cannot read and therefore cannot leak.
 */
export async function authRequest<T>(
  path: string,
  body?: unknown,
  method: 'POST' | 'PATCH' = 'POST',
): Promise<T> {
  useFieldErrors.getState().clear();

  const response = await fetch(`${apiBase().replace(/\/$/, '')}${path}`, {
    method,
    credentials: 'include',
    headers: {
      accept: 'application/json',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (payload ?? {}) as { message?: string; details?: ApiFieldErrors; code?: string };
    const { fields, message } = readErrors(error.message, error.details);
    if (Object.keys(fields).length > 0) markFields(fields);

    throw new AuthRequestError(
      message ?? 'Something went wrong. Please try again.',
      response.status,
      error.details,
      error.code,
    );
  }

  return payload as T;
}

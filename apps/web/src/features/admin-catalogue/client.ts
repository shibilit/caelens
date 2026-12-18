'use client';

import { markFields, useFieldErrors } from '@/components/ui/field-errors';
import { fetchWithReauth } from '@/features/auth/reauth';
import { apiBase } from '@/lib/env';
import { readErrors } from '@/lib/form-errors';

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'AdminApiError';
  }
}

/**
 * Calls the dashboard API from the browser.
 *
 * `credentials: 'include'` carries the httpOnly session cookie; the token is
 * never readable by this code, which is the point. Error messages come back
 * from the API already written for a person, so they are surfaced as-is.
 */
export async function adminFetch<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, headers, ...rest } = init;

  // A fresh save starts with nothing marked.
  if (rest.method && rest.method !== 'GET') useFieldErrors.getState().clear();

  const response = await fetchWithReauth(`${apiBase().replace(/\/$/, '')}${path}`, {
    credentials: 'include',
    ...rest,
    headers: {
      accept: 'application/json',
      ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
  });

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const body = (payload ?? {}) as { message?: string; details?: unknown };
    const { fields, message } = readErrors(body.message, body.details);
    if (Object.keys(fields).length > 0) markFields(fields);

    throw new AdminApiError(
      message ?? `Request failed with status ${response.status}`,
      response.status,
    );
  }

  return payload as T;
}

/** Rupees typed into a form, to the paise the API stores. */
export function rupeesToPaise(value: string | number): number {
  const amount = typeof value === 'number' ? value : Number.parseFloat(value);
  if (Number.isNaN(amount)) return 0;
  return Math.round(amount * 100);
}

/** Paise from the API, as the plain rupee number a form input wants. */
export function paiseToRupeeInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '';
  return String(paise / 100);
}

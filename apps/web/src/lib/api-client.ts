import type { ApiErrorBody } from '@caelens/shared';

import { getServerApiUrl, publicApiUrl } from './env';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: ApiErrorBody['details'],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Abort the request after this many milliseconds. Defaults to 10s. */
  timeoutMs?: number;
}

const isServer = typeof window === 'undefined';

/**
 * Thin fetch wrapper around the CAELENS API.
 *
 * It normalises error responses into `ApiError` so callers never have to parse
 * the error envelope themselves, and always applies a timeout so a slow
 * backend cannot hang a page render.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, timeoutMs = 10_000, headers, ...rest } = options;
  const baseUrl = isServer ? getServerApiUrl() : publicApiUrl;
  const url = `${baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const payload: unknown =
      response.status === 204 ? null : await response.json().catch(() => null);

    if (!response.ok) {
      const error = (payload ?? {}) as Partial<ApiErrorBody>;
      throw new ApiError(
        error.message ?? `Request failed with status ${response.status}`,
        response.status,
        error.code ?? 'UNKNOWN_ERROR',
        error.details,
      );
    }

    return payload as T;
  } finally {
    clearTimeout(timeout);
  }
}

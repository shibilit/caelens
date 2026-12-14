'use client';

import { publicApiUrl } from '@/lib/env';
import { readErrors } from '@/lib/form-errors';

/** An error with the message the API wrote for a person. */
export class NewsletterError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'NewsletterError';
  }
}

/** Posts to a newsletter endpoint. None of them needs a session. */
export async function newsletterPost(path: string, body: unknown): Promise<string> {
  const response = await fetch(`${publicApiUrl.replace(/\/$/, '')}/newsletter/${path}`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => null)) as {
    message?: string | string[];
    details?: unknown;
  } | null;
  // Success answers with a sentence; a refusal may answer with several checks.
  const { message } = readErrors(payload?.message, payload?.details);

  if (!response.ok) {
    throw new NewsletterError(
      message ?? 'Something went wrong. Please try again.',
      response.status,
    );
  }

  return message ?? '';
}

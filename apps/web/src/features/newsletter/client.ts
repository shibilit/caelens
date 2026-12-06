'use client';

import { publicApiUrl } from '@/lib/env';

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
  } | null;
  const message = Array.isArray(payload?.message) ? payload.message[0] : payload?.message;

  if (!response.ok) {
    throw new NewsletterError(
      message ?? 'Something went wrong. Please try again.',
      response.status,
    );
  }

  return message ?? '';
}

'use client';

import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { NewsletterError, newsletterPost } from '../client';

/**
 * The sign-up box. Asking is not subscribing: the reply says a link is on its
 * way, and nobody is on the list until they follow it.
 */
export function NewsletterSignup() {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim();
    if (!email) {
      setError('Enter your email address.');
      return;
    }

    setPending(true);
    try {
      setDone(await newsletterPost('subscribe', { email }));
    } catch (err) {
      setError(
        err instanceof NewsletterError
          ? err.message
          : 'Could not reach the server. Please try again.',
      );
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <p role="status" className="text-lg font-medium">
        {done}
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="newsletter-email" className="sr-only">
          Email address
        </label>
        <input
          id="newsletter-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={320}
          placeholder="you@example.com"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'newsletter-error' : undefined}
          className="rounded-pill border-caelens-ink/25 focus:border-caelens-gold focus:ring-caelens-gold/40 placeholder:text-caelens-ink/35 bg-caelens-ink/[0.04] w-full flex-1 border px-5 py-3 text-sm focus:ring-2 focus:outline-none"
        />
        <Button type="submit" disabled={pending} className="sm:shrink-0">
          {pending && <Spinner className="size-3.5" label="Sending" />}
          Subscribe
        </Button>
      </div>
      {error && (
        <div id="newsletter-error">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
    </form>
  );
}

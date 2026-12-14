'use client';

import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { looksLikeEmail } from '@/components/ui/field-errors';
import { Spinner } from '@/components/ui/spinner';
import { apiFetch } from '@/lib/api-client';

/** Shown in place of "Add to bag" for a size that has sold out. */
export function NotifyMe({ variantId, size }: { variantId: string; size: string }) {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!looksLikeEmail(email.trim())) {
      setError('Please enter your email address.');
      return;
    }

    setSending(true);
    try {
      const { message } = await apiFetch<{ message: string }>('products/stock-alerts', {
        method: 'POST',
        body: { variantId, email: email.trim() },
      });
      setDone(message);
    } catch {
      setError('Could not save that just now. Please try again.');
    } finally {
      setSending(false);
    }
  }

  if (done) return <Alert tone="success">{done}</Alert>;

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <p className="text-sm">
        Sold out in {size}. Leave your email and we will tell you when it is back.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex gap-3">
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          maxLength={320}
          aria-label="Your email address"
          aria-invalid={error ? true : undefined}
          placeholder="you@example.com"
          className="border-caelens-line focus:border-caelens-ink placeholder:text-caelens-muted min-w-0 flex-1 border px-4 py-3 text-sm focus:outline-none aria-[invalid=true]:border-red-600"
        />
        <Button type="submit" disabled={sending} className="shrink-0">
          {sending && <Spinner className="size-3.5" label="Saving" />}
          Notify me
        </Button>
      </div>
    </form>
  );
}

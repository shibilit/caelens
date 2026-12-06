'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { NewsletterError, newsletterPost } from '../client';

/**
 * One button that does what an emailed link is for.
 *
 * Following the link only opens this page; the change is made by pressing the
 * button. Mail scanners and link previews fetch every link in a message, and
 * a link that changed things on a plain visit would confirm — or unsubscribe —
 * people who never clicked it.
 */
export function NewsletterTokenAction({
  token,
  endpoint,
  label,
}: {
  token: string;
  endpoint: 'confirm' | 'unsubscribe';
  label: string;
}) {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setPending(true);
    setError(null);
    try {
      setDone(await newsletterPost(endpoint, { token }));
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
      <div className="space-y-5" role="status">
        <Alert tone="success">{done}</Alert>
        <Link href="/" className="inline-block text-sm underline underline-offset-4">
          Back to the shop
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && <Alert tone="error">{error}</Alert>}
      <Button onClick={() => void run()} disabled={pending}>
        {pending && <Spinner className="size-3.5" label="Working" />}
        {label}
      </Button>
    </div>
  );
}

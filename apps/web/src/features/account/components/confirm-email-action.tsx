'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';

/**
 * A button, not something that happens on opening the page: mail scanners
 * fetch every link in a message.
 */
export function ConfirmEmailAction({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setPending(true);
    setError(null);
    try {
      const { message } = await authRequest<{ message: string }>('/auth/confirm-email', { token });
      setDone(message);
    } catch (err) {
      setError(
        err instanceof AuthRequestError
          ? err.message
          : 'Could not reach the server. Please try again.',
      );
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-5">
        <Alert tone="success">{done}</Alert>
        <Link href="/login" className="inline-block text-sm underline underline-offset-4">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && <Alert tone="error">{error}</Alert>}
      <Button onClick={() => void run()} disabled={pending}>
        {pending && <Spinner className="size-3.5" label="Working" />}
        Use this email
      </Button>
    </div>
  );
}

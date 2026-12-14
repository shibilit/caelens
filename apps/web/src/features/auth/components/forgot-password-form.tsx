'use client';

import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { looksLikeEmail, markFields, summarise } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const email = String(new FormData(event.currentTarget).get('email') ?? '');

    const problems = {
      email: !looksLikeEmail(email.trim()) && 'Please enter your email address.',
    };
    if (!markFields(problems)) {
      setError(summarise(problems));
      return;
    }

    setPending(true);

    try {
      await authRequest<{ message: string }>('/auth/forgot-password', { email });
      setSent(true);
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

  if (sent) {
    return (
      <Alert tone="success">
        If an account exists for that address, a reset link is on its way. The link is valid for one
        hour.
      </Alert>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {error && <Alert tone="error">{error}</Alert>}

      <Field label="Email" name="email" hint="We will send a reset link to this address.">
        {({ inputId, describedBy }) => (
          <Input
            id={inputId}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            maxLength={320}
            placeholder="you@example.com"
            aria-describedby={describedBy}
          />
        )}
      </Field>

      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Spinner className="size-3.5" label="Sending" />}
        Send Reset Link
      </Button>
    </form>
  );
}

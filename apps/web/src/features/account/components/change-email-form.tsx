'use client';

import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { looksLikeEmail, markFields, summarise } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';

/**
 * Asks for the new address and the current password. Nothing changes until
 * the link emailed to the new address is followed.
 */
export function ChangeEmailForm({ currentEmail }: { currentEmail: string }) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSent(null);

    const form = event.currentTarget;
    const data = new FormData(form);
    const newEmail = String(data.get('newEmail') ?? '').trim();
    const currentPassword = String(data.get('currentPassword') ?? '');

    const problems = {
      newEmail: !looksLikeEmail(newEmail) && 'Please enter the new email address.',
      emailPassword: !currentPassword && 'Please enter your password.',
    };
    if (!markFields(problems)) {
      setError(summarise(problems));
      return;
    }

    setPending(true);
    try {
      const { message } = await authRequest<{ message: string }>('/auth/change-email', {
        newEmail,
        currentPassword,
      });
      form.reset();
      setSent(message);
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

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      {sent && <Alert tone="success">{sent}</Alert>}

      <p className="text-caelens-muted text-sm">
        You sign in as <span className="text-white">{currentEmail}</span>.
      </p>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="New email" name="newEmail">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="newEmail"
              type="email"
              autoComplete="email"
              required
              maxLength={320}
            />
          )}
        </Field>

        <Field label="Your password" name="emailPassword">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              maxLength={200}
            />
          )}
        </Field>
      </div>

      <Button type="submit" disabled={pending}>
        {pending && <Spinner className="size-3.5" label="Sending" />}
        Send confirmation link
      </Button>
    </form>
  );
}

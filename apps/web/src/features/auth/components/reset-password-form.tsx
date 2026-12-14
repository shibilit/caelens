'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { markFields, summarise } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';
import { MIN_PASSWORD_LENGTH } from '@caelens/shared';

export function ResetPasswordForm({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') ?? '');
    const confirm = String(data.get('confirm') ?? '');

    const problems = {
      password:
        password.length < MIN_PASSWORD_LENGTH &&
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      confirm: password !== confirm && 'The two passwords do not match.',
    };
    if (!markFields(problems)) {
      setError(summarise(problems));
      return;
    }

    setPending(true);

    try {
      await authRequest<{ message: string }>('/auth/reset-password', { token, password });
      setDone(true);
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
        <Alert tone="success">
          Your password has been changed, and every other session has been signed out.
        </Alert>
        <Link
          href="/login"
          className="rounded-pill bg-caelens-cream text-caelens-bg inline-flex w-full items-center justify-center px-6 py-3 text-sm font-medium"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {error && <Alert tone="error">{error}</Alert>}

      <Field
        label="New password"
        name="password"
        hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
      >
        {({ inputId, describedBy }) => (
          <Input
            id={inputId}
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={200}
            aria-describedby={describedBy}
          />
        )}
      </Field>

      <Field label="Confirm new password" name="confirm">
        {({ inputId }) => (
          <Input
            id={inputId}
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={200}
          />
        )}
      </Field>

      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Spinner className="size-3.5" label="Saving" />}
        Change Password
      </Button>
    </form>
  );
}

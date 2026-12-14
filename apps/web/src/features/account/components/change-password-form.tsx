'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { MIN_PASSWORD_LENGTH } from '@caelens/shared';

import { Alert } from '@/components/ui/alert';
import { markFields, summarise } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';

/**
 * Needs the current password, so a session left open on someone else's
 * screen cannot be used to lock its owner out.
 */
export function ChangePasswordForm() {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setDone(false);

    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get('currentPassword') ?? '');
    const newPassword = String(data.get('newPassword') ?? '');

    const problems = {
      currentPassword: !currentPassword && 'Please enter your current password.',
      newPassword:
        newPassword.length < MIN_PASSWORD_LENGTH &&
        `Your new password needs at least ${MIN_PASSWORD_LENGTH} characters.`,
      confirm:
        newPassword !== String(data.get('confirm') ?? '') && 'The two new passwords do not match.',
    };
    if (!markFields(problems)) {
      setError(summarise(problems));
      return;
    }

    setPending(true);
    try {
      await authRequest('/auth/change-password', { currentPassword, newPassword });
      form.reset();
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

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      {done && (
        <Alert tone="success">
          Password changed. You are still signed in here, and every other device has been signed
          out. We have emailed you to confirm.
        </Alert>
      )}

      <Field label="Current password" name="currentPassword">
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

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="New password"
          name="newPassword"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              name="newPassword"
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
      </div>

      <div className="flex flex-wrap items-center gap-5">
        <Button type="submit" disabled={pending}>
          {pending && <Spinner className="size-3.5" label="Saving" />}
          Change password
        </Button>
        <Link
          href="/forgot-password"
          className="text-caelens-muted text-sm underline-offset-4 hover:underline"
        >
          Forgotten it?
        </Link>
      </div>
    </form>
  );
}

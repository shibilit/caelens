'use client';

import { useEffect, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';
import { settleReauth, useReauth } from '@/features/auth/reauth';

/**
 * Shown over the dashboard when a refund, payout or export wants the person to
 * confirm who they are. Mounted once, in the dashboard layout.
 */
export function ReauthDialog() {
  const open = useReauth((state) => state.open);
  // The form exists only while the dialog is open, so each opening starts clean.
  return open ? <ReauthForm /> : null;
}

function ReauthForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') settleReauth(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') ?? '');
    const code = String(data.get('code') ?? '').trim();

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setPending(true);
    try {
      await authRequest('/auth/reauth', { password, ...(code ? { code } : {}) });
      settleReauth(true);
    } catch (problem) {
      setError(
        problem instanceof AuthRequestError
          ? problem.message
          : 'Could not reach the server. Please try again.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reauth-title"
    >
      <form
        onSubmit={onSubmit}
        noValidate
        className="bg-caelens-surface border-caelens-line w-full max-w-sm space-y-5 rounded-md border p-6"
      >
        <div className="space-y-1">
          <h2 id="reauth-title" className="font-display text-xl">
            Confirm it is you
          </h2>
          <p className="text-caelens-muted text-sm leading-relaxed">
            This action moves money or exports customer data, so we ask again. Enter your password
            and the code from your authenticator app.
          </p>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <Field label="Password" name="password">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="password"
              type="password"
              autoComplete="current-password"
              autoFocus
              required
              maxLength={200}
            />
          )}
        </Field>

        <Field
          label="Code from your app"
          name="code"
          hint="If you just signed in, wait for the next code."
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              name="code"
              inputMode="text"
              autoComplete="one-time-code"
              maxLength={12}
              aria-describedby={describedBy}
              className="tracking-[0.3em]"
            />
          )}
        </Field>

        <div className="flex gap-3">
          <Button type="submit" disabled={pending} className="flex-1">
            {pending && <Spinner className="size-3.5" label="Checking" />}
            Confirm
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => settleReauth(false)}
          >
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}

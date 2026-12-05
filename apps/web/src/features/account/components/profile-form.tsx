'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';
import type { SessionUser } from '@/features/auth/session';

const FIELDS = ['firstName', 'lastName', 'phone'] as const;

/** The API's rule for a mobile number: ten digits from 6–9, optionally +91. */
const INDIAN_MOBILE = /^(?:\+?91[- ]?)?[6-9][0-9]{9}$/;

/** Name and phone. The email is shown, not edited: see the note beside it. */
export function ProfileForm({ user }: { user: SessionUser }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    setSaved(false);

    const data = new FormData(event.currentTarget);
    const body = {
      firstName: String(data.get('firstName') ?? ''),
      lastName: String(data.get('lastName') ?? ''),
      phone: String(data.get('phone') ?? ''),
    };

    // The API checks this too; here it can sit under the field it is about.
    if (body.phone.trim() && !INDIAN_MOBILE.test(body.phone.trim())) {
      setFieldErrors({ phone: 'Enter a ten-digit Indian mobile number' });
      return;
    }

    setPending(true);
    try {
      await authRequest('/auth/me', body, 'PATCH');
      setSaved(true);
      // The header and account page read the name on the server.
      router.refresh();
    } catch (err) {
      if (err instanceof AuthRequestError) {
        // Messages the API ties to one of these fields go under it; anything
        // else, including form-wide ones, goes in the alert.
        const fields = Object.fromEntries(
          FIELDS.flatMap((field) => {
            const message = err.fieldErrors?.[field]?.[0];
            return message ? [[field, message]] : [];
          }),
        );
        setFieldErrors(fields);
        setError(Object.keys(fields).length ? null : err.message);
      } else {
        setError('Could not reach the server. Please try again.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      {saved && <Alert tone="success">Your details are saved.</Alert>}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="First name" error={fieldErrors.firstName}>
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              name="firstName"
              autoComplete="given-name"
              maxLength={120}
              defaultValue={user.firstName ?? ''}
              aria-describedby={describedBy}
            />
          )}
        </Field>

        <Field label="Last name" error={fieldErrors.lastName}>
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              name="lastName"
              autoComplete="family-name"
              maxLength={120}
              defaultValue={user.lastName ?? ''}
              aria-describedby={describedBy}
            />
          )}
        </Field>
      </div>

      <Field
        label="Mobile number"
        hint="Ten digits. Optional; your addresses keep their own number for delivery."
        error={fieldErrors.phone}
      >
        {({ inputId, describedBy }) => (
          <Input
            id={inputId}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            maxLength={16}
            defaultValue={user.phone ?? ''}
            aria-describedby={describedBy}
            invalid={Boolean(fieldErrors.phone)}
          />
        )}
      </Field>

      <Field
        label="Email"
        hint="Your sign-in and where order emails go. To change it, contact us from this address."
      >
        {({ inputId, describedBy }) => (
          <Input
            id={inputId}
            value={user.email}
            readOnly
            className="cursor-default opacity-60"
            aria-describedby={describedBy}
          />
        )}
      </Field>

      <Button type="submit" disabled={pending}>
        {pending && <Spinner className="size-3.5" label="Saving" />}
        Save details
      </Button>
    </form>
  );
}

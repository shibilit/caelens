'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { markFields } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';
import type { SessionUser } from '@/features/auth/session';

/** The API's rule for a mobile number: ten digits from 6–9, optionally +91. */
const INDIAN_MOBILE = /^(?:\+?91[- ]?)?[6-9][0-9]{9}$/;

/** Name and phone. The email is shown here; changing it has its own form. */
export function ProfileForm({ user }: { user: SessionUser }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);

    const data = new FormData(event.currentTarget);
    const body = {
      firstName: String(data.get('firstName') ?? ''),
      lastName: String(data.get('lastName') ?? ''),
      phone: String(data.get('phone') ?? ''),
    };

    // The API checks this too; here it can sit under the field it is about.
    if (body.phone.trim() && !INDIAN_MOBILE.test(body.phone.trim())) {
      markFields({ phone: 'Please enter a 10-digit mobile number.' });
      setError('Please enter a 10-digit mobile number.');
      return;
    }

    setPending(true);
    try {
      await authRequest('/auth/me', body, 'PATCH');
      setSaved(true);
      // The header and account page read the name on the server.
      router.refresh();
    } catch (err) {
      // The boxes the server objected to are already marked.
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
      {saved && <Alert tone="success">Your details are saved.</Alert>}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="First name" name="firstName">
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

        <Field label="Last name" name="lastName">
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
        name="phone"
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
          />
        )}
      </Field>

      <Field label="Email" hint="Your sign-in and where order emails go. Change it below.">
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

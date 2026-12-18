'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { looksLikeEmail, markFields, summarise } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';
import { Turnstile, turnstileSiteKey } from '@/features/auth/components/turnstile';
import { MIN_PASSWORD_LENGTH } from '@caelens/shared';

type Mode = 'login' | 'register';

interface Props {
  mode: Mode;
  /** Where to go after a successful sign-in. */
  redirectTo: string;
  /** Sign-in only: refuse customers, for the admin entrance. */
  requireStaff?: boolean;
  submitLabel?: string;
}

interface SessionResponse {
  user: { id: string; email: string; role: 'CUSTOMER' | 'STAFF' | 'ADMIN' };
}

export function AuthForm({ mode, redirectTo, requireStaff = false, submitLabel }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Sign-up always shows the check. Sign-in shows it only once the server asks,
  // after a few wrong passwords, so ordinary customers never see it.
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const [captchaAsked, setCaptchaAsked] = useState(false);
  const showCaptcha = Boolean(turnstileSiteKey) && (mode === 'register' || captchaAsked);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const data = new FormData(event.currentTarget);
    const payload: Record<string, string> = {
      email: String(data.get('email') ?? ''),
      password: String(data.get('password') ?? ''),
    };

    const problems = {
      email: !looksLikeEmail(payload.email!.trim()) && 'Please enter your email address.',
      password: !payload.password
        ? 'Please enter your password.'
        : mode === 'register' &&
          payload.password.length < MIN_PASSWORD_LENGTH &&
          `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
    if (!markFields(problems)) {
      setFormError(summarise(problems));
      return;
    }

    if (showCaptcha && !captcha) {
      setFormError('Please complete the check below.');
      return;
    }
    if (showCaptcha && captcha) payload.captchaToken = captcha;

    setPending(true);

    if (mode === 'register') {
      const firstName = String(data.get('firstName') ?? '').trim();
      if (firstName) payload.firstName = firstName;
    }

    try {
      const result = await authRequest<SessionResponse>(`/auth/${mode}`, payload);

      if (requireStaff && result.user.role === 'CUSTOMER') {
        // Signed in, but not for here. End the session rather than leave a
        // customer holding admin-scoped cookies.
        await authRequest('/auth/logout').catch(() => undefined);
        setFormError('This account does not have dashboard access.');
        setPending(false);
        return;
      }

      // Server components read the session from cookies, so the cache for this
      // route tree has to be dropped before navigating.
      router.refresh();
      router.replace(redirectTo);
    } catch (error) {
      if (error instanceof AuthRequestError && error.code === 'CAPTCHA_REQUIRED') {
        setCaptchaAsked(true);
      }
      // A token works once: whatever happened, the next attempt needs a new one.
      setCaptcha(null);
      setCaptchaRound((round) => round + 1);
      setFormError(
        error instanceof AuthRequestError
          ? error.message
          : 'Could not reach the server. Please try again.',
      );
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {formError && <Alert tone="error">{formError}</Alert>}

      {mode === 'register' && (
        <Field label="First name" name="firstName">
          {({ inputId }) => (
            <Input id={inputId} name="firstName" autoComplete="given-name" maxLength={120} />
          )}
        </Field>
      )}

      <Field label="Email" name="email">
        {({ inputId }) => (
          <Input
            id={inputId}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            maxLength={320}
            placeholder="you@example.com"
          />
        )}
      </Field>

      <Field
        label="Password"
        name="password"
        hint={mode === 'register' ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}
      >
        {({ inputId, describedBy }) => (
          <Input
            id={inputId}
            name="password"
            type="password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            required
            minLength={mode === 'register' ? MIN_PASSWORD_LENGTH : 1}
            maxLength={200}
            aria-describedby={describedBy}
          />
        )}
      </Field>

      {showCaptcha && <Turnstile key={captchaRound} onToken={setCaptcha} />}

      <Button type="submit" disabled={pending} className="w-full">
        {pending && <Spinner className="size-3.5" label="Signing in" />}
        {submitLabel ?? (mode === 'login' ? 'Sign In' : 'Create Account')}
      </Button>
    </form>
  );
}

'use client';

import QRCode from 'qrcode';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { looksLikeEmail } from '@/components/ui/field-errors';
import { Spinner } from '@/components/ui/spinner';
import { AuthRequestError, authRequest } from '@/features/auth/client';
import { Turnstile, turnstileSiteKey } from '@/features/auth/components/turnstile';

/**
 * Signing in to the dashboard: password first, then the code from an
 * authenticator app. The first time, the person sets the app up here, and is
 * shown their recovery codes once.
 *
 * The password step does not sign anyone in when a second step is needed; the
 * server answers with a short-lived pass that is good only for finishing it.
 */

type Step =
  | { name: 'password' }
  | { name: 'code'; mfaToken: string }
  | { name: 'setup'; mfaToken: string; secret: string; uri: string; qr: string }
  | { name: 'recovery'; codes: string[] };

interface SessionResponse {
  user: { id: string; email: string; role: 'CUSTOMER' | 'STAFF' | 'ADMIN' };
}
interface ChallengeResponse {
  mfaRequired: true;
  mode: 'verify' | 'enroll';
  mfaToken: string;
}
interface EnrolledResponse extends SessionResponse {
  recoveryCodes: string[];
}

const timedOut = (error: unknown) =>
  error instanceof AuthRequestError && /timed out/i.test(error.message);

export function AdminSignIn({ redirectTo }: { redirectTo: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: 'password' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Asked for only after the server has seen several wrong passwords.
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const [captchaAsked, setCaptchaAsked] = useState(false);

  function fail(problem: unknown) {
    if (problem instanceof AuthRequestError && problem.code === 'CAPTCHA_REQUIRED') {
      setCaptchaAsked(true);
    }
    // A token works once: the next password attempt needs a new one.
    setCaptcha(null);
    setCaptchaRound((round) => round + 1);
    if (timedOut(problem)) {
      // The five minutes ran out: back to the start rather than a dead end.
      setStep({ name: 'password' });
    }
    setError(
      problem instanceof AuthRequestError
        ? problem.message
        : 'Could not reach the server. Please try again.',
    );
    setPending(false);
  }

  function finish() {
    // Server components read the session from cookies, so the cache for this
    // route tree has to be dropped before navigating.
    router.refresh();
    router.replace(redirectTo);
  }

  async function onPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '').trim();
    const password = String(data.get('password') ?? '');

    if (!looksLikeEmail(email) || !password) {
      setError('Please enter your email address and password.');
      return;
    }

    if (captchaAsked && turnstileSiteKey && !captcha) {
      setError('Please complete the check below.');
      return;
    }

    setPending(true);
    try {
      const result = await authRequest<SessionResponse | ChallengeResponse>('/auth/login', {
        email,
        password,
        ...(captcha ? { captchaToken: captcha } : {}),
      });

      if ('mfaRequired' in result) {
        if (result.mode === 'verify') {
          setStep({ name: 'code', mfaToken: result.mfaToken });
        } else {
          const setup = await authRequest<{ secret: string; otpauthUri: string }>(
            '/auth/mfa/setup',
            { mfaToken: result.mfaToken },
          );
          setStep({
            name: 'setup',
            mfaToken: result.mfaToken,
            secret: setup.secret,
            uri: setup.otpauthUri,
            qr: await QRCode.toDataURL(setup.otpauthUri, { margin: 1, width: 200 }),
          });
        }
        setPending(false);
        return;
      }

      if (result.user.role === 'CUSTOMER') {
        // Signed in, but not for here. End the session rather than leave a
        // customer holding dashboard-scoped cookies.
        await authRequest('/auth/logout').catch(() => undefined);
        setError('This account does not have dashboard access.');
        setPending(false);
        return;
      }

      finish();
    } catch (problem) {
      fail(problem);
    }
  }

  async function onCode(event: FormEvent<HTMLFormElement>, path: string, token: string) {
    event.preventDefault();
    setError(null);

    const code = String(new FormData(event.currentTarget).get('code') ?? '').trim();
    if (!code) {
      setError('Please enter the code from your authenticator app.');
      return;
    }

    setPending(true);
    try {
      const result = await authRequest<SessionResponse | EnrolledResponse>(path, {
        mfaToken: token,
        code,
      });

      if ('recoveryCodes' in result) {
        setStep({ name: 'recovery', codes: result.recoveryCodes });
        setPending(false);
        return;
      }
      finish();
    } catch (problem) {
      fail(problem);
    }
  }

  if (step.name === 'password') {
    return (
      // A key per step, so React builds fresh inputs: otherwise the code box would
      // inherit what was typed into the password box.
      <form key="password" onSubmit={onPassword} className="space-y-5" noValidate>
        {error && <Alert tone="error">{error}</Alert>}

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
            />
          )}
        </Field>

        <Field label="Password" name="password">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={200}
            />
          )}
        </Field>

        {captchaAsked && turnstileSiteKey && <Turnstile key={captchaRound} onToken={setCaptcha} />}

        <Button type="submit" disabled={pending} className="w-full">
          {pending && <Spinner className="size-3.5" label="Signing in" />}
          Continue
        </Button>
      </form>
    );
  }

  if (step.name === 'code') {
    return (
      <form
        key="code"
        onSubmit={(event) => onCode(event, '/auth/mfa/verify', step.mfaToken)}
        className="space-y-5"
        noValidate
      >
        {error && <Alert tone="error">{error}</Alert>}

        <p className="text-caelens-muted text-sm leading-relaxed">
          Open your authenticator app and enter the six-digit code for CAELENS. Lost your phone? Use
          one of your recovery codes instead.
        </p>

        <Field label="Code" name="code">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="code"
              inputMode="text"
              autoComplete="one-time-code"
              autoFocus
              required
              maxLength={12}
              className="tracking-[0.3em]"
            />
          )}
        </Field>

        <Button type="submit" disabled={pending} className="w-full">
          {pending && <Spinner className="size-3.5" label="Checking" />}
          Sign In
        </Button>
        <button
          type="button"
          className="text-caelens-muted w-full text-xs underline underline-offset-4"
          onClick={() => {
            setError(null);
            setStep({ name: 'password' });
          }}
        >
          Start again
        </button>
      </form>
    );
  }

  if (step.name === 'setup') {
    return (
      <form
        key="setup"
        onSubmit={(event) => onCode(event, '/auth/mfa/enable', step.mfaToken)}
        className="space-y-5"
        noValidate
      >
        {error && <Alert tone="error">{error}</Alert>}

        <p className="text-caelens-muted text-sm leading-relaxed">
          Dashboard sign-in needs a second step. Scan this with an authenticator app (Google
          Authenticator, Microsoft Authenticator, 1Password, Authy), then type the six-digit code it
          shows.
        </p>

        <div className="flex justify-center">
          {/* A data: URL made in this browser, so there is nothing for next/image to optimise. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={step.qr}
            width={200}
            height={200}
            alt="QR code for your authenticator app"
            className="rounded-md bg-white p-1"
          />
        </div>

        <details className="text-caelens-muted text-xs">
          <summary className="cursor-pointer">Cannot scan it? Enter the key by hand</summary>
          <p className="mt-2 font-mono text-sm break-all select-all">
            {step.secret.replace(/(.{4})/g, '$1 ').trim()}
          </p>
        </details>

        <Field label="Code from the app" name="code">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={6}
              className="tracking-[0.3em]"
            />
          )}
        </Field>

        <Button type="submit" disabled={pending} className="w-full">
          {pending && <Spinner className="size-3.5" label="Checking" />}
          Turn on and sign in
        </Button>
      </form>
    );
  }

  return <RecoveryCodes key="recovery" codes={step.codes} onDone={finish} />;
}

/** Shown once, right after setup. Each code works one time, if the phone is ever lost. */
function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <div className="space-y-5">
      <Alert tone="success">Two-step sign-in is on.</Alert>

      <p className="text-caelens-muted text-sm leading-relaxed">
        Save these recovery codes somewhere safe, such as a password manager. Each works once if you
        lose your phone. <strong>They will not be shown again.</strong>
      </p>

      <ul className="border-caelens-line grid grid-cols-2 gap-2 rounded-md border bg-white/5 p-4 font-mono text-sm">
        {codes.map((code) => (
          <li key={code} className="select-all">
            {code}
          </li>
        ))}
      </ul>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => {
          void navigator.clipboard.writeText(codes.join('\n')).then(() => setCopied(true));
        }}
      >
        {copied ? 'Copied' : 'Copy the codes'}
      </Button>

      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
          className="mt-1"
        />
        <span>I have saved these codes.</span>
      </label>

      <Button type="button" disabled={!saved} className="w-full" onClick={onDone}>
        Open the dashboard
      </Button>
    </div>
  );
}

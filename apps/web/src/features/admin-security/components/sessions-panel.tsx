'use client';

import { useCallback, useEffect, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';

interface Session {
  id: string;
  current: boolean;
  userAgent: string | null;
  ipAddress: string | null;
  signedInAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

/** "Chrome on Windows" from the browser's own description of itself. Best effort. */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';

  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\/|Opera/.test(userAgent)
      ? 'Opera'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Chrome\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : 'A browser';

  const system = /Windows/.test(userAgent)
    ? 'Windows'
    : /iPhone|iPad/.test(userAgent)
      ? 'iOS'
      : /Android/.test(userAgent)
        ? 'Android'
        : /Mac OS X/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : null;

  return system ? `${browser} on ${system}` : browser;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * The places the account is signed in, with a way to end any of them. Loaded in
 * the browser rather than on the server because "this device" is known from a
 * cookie that is sent only to the sign-in routes.
 */
export function SessionsPanel() {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSessions(await adminFetch<Session[]>('/auth/sessions'));
      setError(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not load your sessions.');
    }
  }, []);

  // The first load, written out here (rather than calling `load`) so that nothing
  // is set while the effect itself runs: only when the answer comes back.
  useEffect(() => {
    let current = true;
    adminFetch<Session[]>('/auth/sessions')
      .then((rows) => current && setSessions(rows))
      .catch(
        (problem: unknown) =>
          current &&
          setError(problem instanceof Error ? problem.message : 'Could not load your sessions.'),
      );
    return () => {
      current = false;
    };
  }, []);

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await action();
      await load();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That did not work. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  if (sessions === null && !error) {
    return <Spinner className="size-4" label="Loading your sessions" />;
  }

  const others = sessions?.filter((session) => !session.current) ?? [];

  return (
    <div className="space-y-6">
      {error && <Alert tone="error">{error}</Alert>}

      <ul className="divide-caelens-line border-caelens-line divide-y border">
        {(sessions ?? []).map((session) => (
          <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="space-y-1">
              <p className="text-sm">
                {describeDevice(session.userAgent)}
                {session.current && (
                  <span className="text-caelens-muted ml-2 text-xs tracking-wide uppercase">
                    This device
                  </span>
                )}
              </p>
              <p className="text-caelens-muted text-xs">
                {session.ipAddress ?? 'Unknown address'} · signed in {when(session.signedInAt)} ·
                last active {when(session.lastActiveAt)}
              </p>
            </div>

            {!session.current && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run(session.id, () =>
                    adminFetch(`/auth/sessions/${session.id}`, { method: 'DELETE' }),
                  )
                }
              >
                {busy === session.id ? 'Signing out...' : 'Sign out'}
              </Button>
            )}
          </li>
        ))}
      </ul>

      {others.length > 0 && (
        <Button
          variant="outline"
          disabled={busy !== null}
          onClick={() =>
            void run('others', () => adminFetch('/auth/sessions/revoke-others', { method: 'POST' }))
          }
        >
          {busy === 'others' ? 'Signing out...' : 'Sign out every other device'}
        </Button>
      )}

      <p className="text-caelens-muted text-xs leading-relaxed">
        See one you do not recognise? Sign it out, then change your password. Dashboard sessions end
        after two hours unused, and twelve hours at the most.
      </p>
    </div>
  );
}

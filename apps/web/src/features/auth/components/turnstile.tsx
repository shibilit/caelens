'use client';

import { useEffect, useRef } from 'react';

/**
 * Cloudflare Turnstile, the "are you a person" box. Shown only where the site key
 * is configured; without one it renders nothing and the server does not ask.
 *
 * The visitor solves it, and the token it hands back goes to the server with the
 * form. A token works once, so after each attempt the parent mounts a fresh
 * widget by changing its `key`.
 */

interface TurnstileApi {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** The public half of the key pair. Written into the page when it is built. */
export const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || undefined;

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();

  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error('The check could not be loaded.'));
    };
    document.head.appendChild(script);
  });

  return loading;
}

export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!turnstileSiteKey) return;

    let cancelled = false;
    let widget: string | undefined;

    loadScript()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile) return;
        widget = window.turnstile.render(box.current, {
          sitekey: turnstileSiteKey,
          theme: 'dark',
          callback: (token: string) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => onToken(null),
        });
      })
      .catch(() => onToken(null));

    return () => {
      cancelled = true;
      if (widget && window.turnstile) window.turnstile.remove(widget);
    };
  }, [onToken]);

  if (!turnstileSiteKey) return null;
  return <div ref={box} className="flex min-h-[65px] justify-center" />;
}

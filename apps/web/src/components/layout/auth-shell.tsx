import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Centred card used by every sign-in, registration and recovery page.
 *
 * Coffee, like the header and footer around it: signing in is a moment of
 * entering the brand, and the gold glow and glass card were drawn for it.
 */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="theme-dark bg-caelens-bg relative flex min-h-dvh items-center justify-center px-6 py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(221,166,109,0.14),transparent_62%)]"
      />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-10 text-center">
          <Link
            href="/"
            className="text-xl font-semibold tracking-[0.18em] text-white transition-opacity hover:opacity-80"
          >
            CAELENS
          </Link>
        </div>

        <div className="bg-caelens-surface/60 rounded-2xl border border-white/10 p-8 backdrop-blur-xl">
          <h1 className="text-2xl font-semibold text-white">{title}</h1>
          {subtitle && <p className="text-caelens-cream/55 mt-2 text-sm">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>

        {footer && <div className="text-caelens-cream/55 mt-6 text-center text-sm">{footer}</div>}
      </div>
    </main>
  );
}

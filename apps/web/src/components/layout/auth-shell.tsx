import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Centred card used by every sign-in, registration and recovery page.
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
    <main className="bg-caelens-bg relative flex min-h-dvh items-center justify-center px-6 py-32">
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-10 text-center">
          <Link
            href="/"
            className="text-xl font-semibold tracking-[0.18em] text-white transition-opacity hover:opacity-80"
          >
            CAELENS
          </Link>
        </div>

        <div className="bg-caelens-surface/60 border-caelens-line rounded-2xl border p-8 backdrop-blur-xl">
          <h1 className="text-2xl font-semibold text-white">{title}</h1>
          {subtitle && <p className="text-caelens-muted mt-2 text-sm">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>

        {footer && <div className="text-caelens-muted mt-6 text-center text-sm">{footer}</div>}
      </div>
    </main>
  );
}

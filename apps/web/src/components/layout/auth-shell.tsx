import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Centred column used by every sign-in, registration and recovery page.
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
    <main className="bg-caelens-bg grid min-h-dvh lg:grid-cols-2">
      <div className="bg-caelens-surface relative hidden lg:block">
        <Image
          src="/images/placeholder/knit-3.jpg"
          alt=""
          fill
          priority
          sizes="(max-width: 1024px) 1px, 50vw"
          className="object-cover"
        />
      </div>

      <div className="flex items-center justify-center px-6 py-20">
        <div className="w-full max-w-sm">
          <div className="mb-10 text-center">
            <Link
              href="/"
              className="font-display pl-[0.34em] text-[22px] tracking-[0.34em] transition-opacity hover:opacity-60"
            >
              CAELENS
            </Link>
          </div>

          <div className="text-center">
            <h1 className="text-3xl">{title}</h1>
            {subtitle && <p className="text-caelens-muted mt-2 text-sm">{subtitle}</p>}
            <div className="mt-10 text-left">{children}</div>
          </div>

          {footer && <div className="text-caelens-muted mt-6 text-center text-sm">{footer}</div>}
        </div>
      </div>
    </main>
  );
}

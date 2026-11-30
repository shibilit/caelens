import { Suspense } from 'react';

import { BackendStatus } from '@/components/system/backend-status';

export const dynamic = 'force-dynamic';

function StatusSkeleton() {
  return (
    <div className="bg-caelens-surface/50 h-64 w-full max-w-xl animate-pulse rounded-2xl border border-white/10" />
  );
}

export default function HomePage() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 py-24">
      {/* Warm radial wash standing in for the 3D hero scene built in M4. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(221,166,109,0.16),transparent_62%)]"
      />

      <div className="relative z-10 flex w-full flex-col items-center gap-14">
        <div className="text-center">
          <p className="text-caelens-gold text-xs tracking-[0.42em] uppercase">Men’s Fashion</p>
          <h1 className="mt-5 text-5xl leading-[1.05] font-semibold tracking-tight text-white sm:text-7xl">
            CAELENS
          </h1>
          <p className="text-caelens-cream/60 mx-auto mt-5 max-w-md text-sm leading-relaxed text-balance sm:text-base">
            Premium everyday wear for modern men. The storefront, the 3D hero campaign and the admin
            dashboard are being built milestone by milestone.
          </p>
        </div>

        <Suspense fallback={<StatusSkeleton />}>
          <BackendStatus />
        </Suspense>

        <footer className="text-caelens-cream/35 text-center text-xs">
          Foundation milestone · Next.js + NestJS + PostgreSQL
        </footer>
      </div>
    </main>
  );
}

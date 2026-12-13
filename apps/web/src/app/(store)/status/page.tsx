import type { Metadata } from 'next';
import { Suspense } from 'react';

import { BackendStatus } from '@/components/system/backend-status';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'System status',
  description: 'Live health of the CAELENS API and database.',
};

function StatusSkeleton() {
  return (
    <div className="bg-caelens-surface/50 border-caelens-line h-64 w-full max-w-xl animate-pulse rounded-2xl border" />
  );
}

/**
 * Internal status page. It calls the API on every request, so it doubles as an
 * end-to-end check that Next.js, NestJS and PostgreSQL are all reachable.
 */
export default function StatusPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-10 px-6 py-32">
      <div className="text-center">
        <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">CAELENS</p>
        <h1 className="mt-4 text-3xl font-semibold text-white sm:text-4xl">System status</h1>
      </div>

      <Suspense fallback={<StatusSkeleton />}>
        <BackendStatus />
      </Suspense>
    </main>
  );
}

import Link from 'next/link';

import { EmptyState } from '@/components/content/empty-state';

export default function NotFound() {
  return (
    <main className="bg-caelens-bg flex min-h-dvh flex-col items-center justify-center gap-8 px-6 py-12 text-center">
      <h1 className="text-3xl sm:text-4xl">This page doesn’t exist</h1>
      <EmptyState image="jacket-1" message="Error 404">
        <Link href="/" className="eyebrow link-rule">
          Back to CAELENS
        </Link>
      </EmptyState>
    </main>
  );
}

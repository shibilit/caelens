import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <p className="text-caelens-gold text-xs tracking-[0.4em] uppercase">404</p>
      <h1 className="text-3xl font-semibold text-white sm:text-4xl">This page doesn’t exist</h1>
      <Link
        href="/"
        className="rounded-pill border-caelens-gold/40 text-caelens-gold hover:bg-caelens-gold hover:text-caelens-ink border px-6 py-2.5 text-sm transition-colors"
      >
        Back to CAELENS
      </Link>
    </main>
  );
}

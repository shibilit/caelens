import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { SignOutButton } from '@/features/auth/components/sign-out-button';
import { canUseAdmin, getSessionUser } from '@/features/auth/session';

export const metadata: Metadata = { title: 'Your account' };
export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const user = await getSessionUser();

  // The authoritative check. Middleware only redirects early for a nicer
  // experience; this is what actually protects the page.
  if (!user) redirect('/login');

  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-6 pt-36 pb-24">
      <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Your account</p>
      <h1 className="mt-4 text-4xl font-semibold text-white">{name}</h1>
      <p className="text-caelens-cream/55 mt-2 text-sm">{user.email}</p>

      <div className="bg-caelens-surface/50 mt-10 rounded-2xl border border-white/10 p-6">
        <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Coming next</h2>
        <ul className="text-caelens-cream/60 mt-4 space-y-2 text-sm">
          <li>Order history — M6</li>
          <li>Saved addresses — M6</li>
          <li>Returns and exchanges — M7</li>
        </ul>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        {canUseAdmin(user.role) && (
          <Link
            href="/admin"
            className="rounded-pill border-caelens-gold/40 text-caelens-gold hover:bg-caelens-gold hover:text-caelens-ink inline-flex items-center border px-5 py-2.5 text-sm transition-colors"
          >
            Open the dashboard
          </Link>
        )}
        <SignOutButton redirectTo="/" />
      </div>
    </main>
  );
}

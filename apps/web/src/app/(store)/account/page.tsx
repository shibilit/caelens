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

      <nav className="mt-10 grid gap-4 sm:grid-cols-3">
        <Link
          href="/account/orders"
          className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6 transition-colors hover:border-white/25"
        >
          <h2 className="text-base font-medium text-white">Orders</h2>
          <p className="text-caelens-cream/55 mt-1 text-sm">
            Everything you have ordered, and where it has got to.
          </p>
        </Link>

        <Link
          href="/account/addresses"
          className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6 transition-colors hover:border-white/25"
        >
          <h2 className="text-base font-medium text-white">Addresses</h2>
          <p className="text-caelens-cream/55 mt-1 text-sm">Saved addresses, ready at checkout.</p>
        </Link>

        <Link
          href="/account/profile"
          className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6 transition-colors hover:border-white/25"
        >
          <h2 className="text-base font-medium text-white">Your details</h2>
          <p className="text-caelens-cream/55 mt-1 text-sm">Name, phone and password.</p>
        </Link>
      </nav>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        {canUseAdmin(user.role) && (
          <Link
            href="/admin"
            className="rounded-pill border-caelens-gold/40 text-caelens-gold hover:bg-caelens-gold hover:text-caelens-bg inline-flex items-center border px-5 py-2.5 text-sm transition-colors"
          >
            Open the dashboard
          </Link>
        )}
        <SignOutButton redirectTo="/" />
      </div>
    </main>
  );
}

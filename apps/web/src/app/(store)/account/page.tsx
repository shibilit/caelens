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
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-6 pt-[calc(var(--header-h)+3rem)] pb-24">
      <p className="eyebrow text-caelens-muted">Your account</p>
      <h1 className="mt-4 text-4xl text-white lg:text-5xl">{name}</h1>
      <p className="text-caelens-muted mt-2 text-sm">{user.email}</p>

      <nav className="border-caelens-line mt-12 border-t">
        <Link
          href="/wishlist"
          className="border-caelens-line hover:bg-caelens-surface block border-b px-1 py-6 transition-colors"
        >
          <h2 className="eyebrow">Wishlist</h2>
          <p className="text-caelens-muted mt-2 text-sm">Pieces you saved on this device.</p>
        </Link>

        <Link
          href="/account/orders"
          className="border-caelens-line hover:bg-caelens-surface block border-b px-1 py-6 transition-colors"
        >
          <h2 className="eyebrow">Orders</h2>
          <p className="text-caelens-muted mt-2 text-sm">
            Everything you have ordered, and where it has got to.
          </p>
        </Link>

        <Link
          href="/account/addresses"
          className="border-caelens-line hover:bg-caelens-surface block border-b px-1 py-6 transition-colors"
        >
          <h2 className="eyebrow">Addresses</h2>
          <p className="text-caelens-muted mt-2 text-sm">Saved addresses, ready at checkout.</p>
        </Link>

        <Link
          href="/account/profile"
          className="border-caelens-line hover:bg-caelens-surface block border-b px-1 py-6 transition-colors"
        >
          <h2 className="eyebrow">Your details</h2>
          <p className="text-caelens-muted mt-2 text-sm">Name, phone and password.</p>
        </Link>
      </nav>

      <div className="mt-8 flex flex-wrap items-center gap-8">
        {canUseAdmin(user.role) && (
          <Link href="/admin" className="eyebrow link-rule">
            Open the dashboard
          </Link>
        )}
        <SignOutButton redirectTo="/" />
      </div>
    </main>
  );
}

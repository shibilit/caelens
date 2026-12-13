import type { Metadata } from 'next';

import { apiGetAsUser, getSessionUser } from '@/features/auth/session';
import { CheckoutForm } from '@/features/checkout/components/checkout-form';
import type { Address } from '@/features/checkout/types';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false },
};

// The bag lives in the browser and the address book belongs to whoever is
// signed in, so there is nothing here worth caching.
export const dynamic = 'force-dynamic';

export default async function CheckoutPage() {
  // Checkout is deliberately open to guests (PRD §4.6), so a missing session
  // is not a redirect — it only means there is no address book to offer.
  const user = await getSessionUser();
  const savedAddresses = user ? ((await apiGetAsUser<Address[]>('/addresses')) ?? []) : [];

  return (
    <main className="mx-auto min-h-dvh w-full max-w-6xl px-6 pt-[calc(var(--header-h)+3rem)] pb-24">
      <p className="eyebrow text-caelens-muted text-center">Checkout</p>
      <h1 className="mt-4 text-center text-4xl lg:text-5xl">Almost yours</h1>

      <div className="mt-12">
        <CheckoutForm user={user ? { email: user.email } : null} savedAddresses={savedAddresses} />
      </div>
    </main>
  );
}

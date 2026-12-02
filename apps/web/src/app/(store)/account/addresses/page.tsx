import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getSessionUser } from '@/features/auth/session';
import { AddressBook } from '@/features/checkout/components/address-book';
import { getMyAddresses } from '@/features/checkout/server';

export const metadata: Metadata = {
  title: 'Your addresses',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function AccountAddressesPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/account/addresses');

  const addresses = await getMyAddresses();

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-6 pt-36 pb-24">
      <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Your account</p>
      <h1 className="mt-4 text-4xl font-semibold text-white">Addresses</h1>
      <p className="text-caelens-cream/55 mt-2 text-sm">
        Saved addresses appear at checkout. The default one is selected for you.
      </p>

      <div className="mt-12">
        <AddressBook addresses={addresses} />
      </div>
    </main>
  );
}

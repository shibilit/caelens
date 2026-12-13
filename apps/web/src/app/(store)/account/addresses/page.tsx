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
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-6 pt-[calc(var(--header-h)+3rem)] pb-24">
      <p className="eyebrow text-caelens-muted">Your account</p>
      <h1 className="mt-4 text-4xl text-white lg:text-5xl">Addresses</h1>
      <p className="text-caelens-muted mt-2 text-sm">
        Saved addresses appear at checkout. The default one is selected for you.
      </p>

      <div className="mt-12">
        <AddressBook addresses={addresses} />
      </div>
    </main>
  );
}

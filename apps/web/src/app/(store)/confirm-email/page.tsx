import type { Metadata } from 'next';

import { ConfirmEmailAction } from '@/features/account/components/confirm-email-action';

export const metadata: Metadata = {
  title: 'Confirm your new email',
  robots: { index: false, follow: false },
};

/** Outside /account: the link may be opened on a device that is not signed in. */
export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-xl px-6 pt-36 pb-24">
      <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Your account</p>
      <h1 className="mt-4 text-4xl font-semibold text-white">Confirm your new email</h1>

      {token ? (
        <>
          <p className="text-caelens-cream/60 mt-3 text-sm">
            Your account will sign in with this address from now on, and every device will be signed
            out.
          </p>
          <div className="mt-8">
            <ConfirmEmailAction token={token} />
          </div>
        </>
      ) : (
        <p className="text-caelens-cream/60 mt-3 text-sm">
          This page is opened from the link we email to your new address.
        </p>
      )}
    </main>
  );
}

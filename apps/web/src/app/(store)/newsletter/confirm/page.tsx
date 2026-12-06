import type { Metadata } from 'next';

import { NewsletterTokenAction } from '@/features/newsletter/components/token-action';

export const metadata: Metadata = {
  title: 'Confirm your subscription',
  robots: { index: false, follow: false },
};

export default async function ConfirmNewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-xl px-6 pt-36 pb-24">
      <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Newsletter</p>
      <h1 className="mt-4 text-4xl font-semibold text-white">Confirm your subscription</h1>

      {token ? (
        <>
          <p className="text-caelens-cream/60 mt-3 text-sm">
            One more step, so we know it was you who asked.
          </p>
          <div className="mt-8">
            <NewsletterTokenAction token={token} endpoint="confirm" label="Yes, subscribe me" />
          </div>
        </>
      ) : (
        <p className="text-caelens-cream/60 mt-3 text-sm">
          This page is opened from the link in the email we sent you. Sign up again from the bottom
          of the homepage to get a new one.
        </p>
      )}
    </main>
  );
}

import type { Metadata } from 'next';

import { NewsletterTokenAction } from '@/features/newsletter/components/token-action';

export const metadata: Metadata = {
  title: 'Unsubscribe',
  robots: { index: false, follow: false },
};

export default async function UnsubscribeNewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-xl px-6 pt-36 pb-24">
      <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Newsletter</p>
      <h1 className="mt-4 text-4xl font-semibold text-white">Unsubscribe</h1>

      {token ? (
        <>
          <p className="text-caelens-cream/60 mt-3 text-sm">
            You will not be emailed the newsletter again. Order and account emails are separate and
            carry on.
          </p>
          <div className="mt-8">
            <NewsletterTokenAction token={token} endpoint="unsubscribe" label="Unsubscribe me" />
          </div>
        </>
      ) : (
        <p className="text-caelens-cream/60 mt-3 text-sm">
          This page is opened from the unsubscribe link at the bottom of a newsletter. If you cannot
          find one, write to us and we will remove you.
        </p>
      )}
    </main>
  );
}

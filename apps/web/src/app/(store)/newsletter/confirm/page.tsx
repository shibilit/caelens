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
    <main className="mx-auto min-h-dvh w-full max-w-xl px-6 pt-[calc(var(--header-h)+3rem)] pb-24">
      <p className="eyebrow text-caelens-muted">Newsletter</p>
      <h1 className="mt-4 text-4xl text-white lg:text-5xl">Confirm your subscription</h1>

      {token ? (
        <>
          <p className="text-caelens-muted mt-3 text-sm">
            One more step, so we know it was you who asked.
          </p>
          <div className="mt-8">
            <NewsletterTokenAction token={token} endpoint="confirm" label="Yes, subscribe me" />
          </div>
        </>
      ) : (
        <p className="text-caelens-muted mt-3 text-sm">
          This page is opened from the link in the email we sent you. Sign up again from the bottom
          of the homepage to get a new one.
        </p>
      )}
    </main>
  );
}

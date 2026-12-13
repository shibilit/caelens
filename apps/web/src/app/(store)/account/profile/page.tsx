import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { ChangeEmailForm } from '@/features/account/components/change-email-form';
import { ChangePasswordForm } from '@/features/account/components/change-password-form';
import { ProfileForm } from '@/features/account/components/profile-form';
import { getSessionUser } from '@/features/auth/session';

export const metadata: Metadata = {
  title: 'Your details',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function AccountProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/account/profile');

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-6 pt-36 pb-24">
      <Link
        href="/account"
        className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase hover:underline"
      >
        Your account
      </Link>
      <h1 className="mt-4 text-4xl font-semibold text-white">Your details</h1>

      <section
        aria-labelledby="details-heading"
        className="bg-caelens-surface/50 border-caelens-line mt-12 rounded-2xl border p-6 sm:p-8"
      >
        <h2 id="details-heading" className="mb-6 text-base font-medium text-white">
          Name and contact
        </h2>
        <ProfileForm user={user} />
      </section>

      <section
        aria-labelledby="email-heading"
        className="bg-caelens-surface/50 border-caelens-line mt-6 rounded-2xl border p-6 sm:p-8"
      >
        <h2 id="email-heading" className="text-base font-medium text-white">
          Email
        </h2>
        <p className="text-caelens-muted mt-1 mb-6 text-sm">
          We send a link to the new address. Nothing changes until it is followed.
        </p>
        <ChangeEmailForm currentEmail={user.email} />
      </section>

      <section
        aria-labelledby="password-heading"
        className="bg-caelens-surface/50 border-caelens-line mt-6 rounded-2xl border p-6 sm:p-8"
      >
        <h2 id="password-heading" className="text-base font-medium text-white">
          Password
        </h2>
        <p className="text-caelens-muted mt-1 mb-6 text-sm">
          Changing it signs out every other device signed in to this account.
        </p>
        <ChangePasswordForm />
      </section>
    </main>
  );
}

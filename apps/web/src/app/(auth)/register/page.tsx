import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AuthShell } from '@/components/layout/auth-shell';
import { AuthForm } from '@/features/auth/components/auth-form';
import { getSessionUser } from '@/features/auth/session';

export const metadata: Metadata = { title: 'Create an account' };
export const dynamic = 'force-dynamic';

export default async function RegisterPage() {
  if (await getSessionUser()) redirect('/account');

  return (
    <AuthShell
      title="Create your account"
      subtitle="Order history and saved addresses, in one place. You can also check out as a guest."
      footer={
        <>
          Already registered?{' '}
          <Link href="/login" className="text-caelens-gold hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <AuthForm mode="register" redirectTo="/account" />
    </AuthShell>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AuthShell } from '@/components/layout/auth-shell';
import { AuthForm } from '@/features/auth/components/auth-form';
import { getSessionUser } from '@/features/auth/session';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await getSessionUser()) redirect('/account');

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to track orders and manage your addresses."
      footer={
        <>
          New to CAELENS?{' '}
          <Link href="/register" className="text-caelens-gold hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <AuthForm mode="login" redirectTo="/account" />

      <p className="mt-5 text-center text-sm">
        <Link href="/forgot-password" className="text-caelens-cream/55 hover:text-caelens-cream">
          Forgot your password?
        </Link>
      </p>
    </AuthShell>
  );
}

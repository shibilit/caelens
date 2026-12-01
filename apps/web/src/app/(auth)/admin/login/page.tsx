import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { AuthShell } from '@/components/layout/auth-shell';
import { AuthForm } from '@/features/auth/components/auth-form';
import { canUseAdmin, getSessionUser } from '@/features/auth/session';

export const metadata: Metadata = { title: 'Dashboard sign in', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getSessionUser();
  if (canUseAdmin(user?.role)) redirect('/admin');

  const { next } = await searchParams;
  // Only same-site paths, so `?next=` cannot be used to bounce an admin to
  // another origin after they sign in.
  const redirectTo = next?.startsWith('/') && !next.startsWith('//') ? next : '/admin';

  return (
    <AuthShell title="Dashboard" subtitle="Staff and administrators only.">
      <AuthForm mode="login" redirectTo={redirectTo} requireStaff submitLabel="Sign In" />
    </AuthShell>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  Boxes,
  Image as ImageIcon,
  LayoutDashboard,
  Receipt,
  RotateCcw,
  Shirt,
  Tags,
  Truck,
  Wallet,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { SignOutButton } from '@/features/auth/components/sign-out-button';
import { canUseAdmin, getSessionUser } from '@/features/auth/session';

export const metadata: Metadata = {
  title: { default: 'Dashboard', template: '%s · CAELENS Dashboard' },
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

const NAV = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/orders', label: 'Orders', icon: Receipt },
  { href: '/admin/returns', label: 'Returns', icon: RotateCcw },
  { href: '/admin/payables', label: 'Supplier payables', icon: Wallet },
  { href: '/admin/products', label: 'Products', icon: Shirt },
  { href: '/admin/inventory', label: 'Inventory', icon: Boxes },
  { href: '/admin/catalogue', label: 'Categories & colours', icon: Tags },
  { href: '/admin/homepage', label: 'Homepage', icon: ImageIcon },
  { href: '/admin/shipping', label: 'Delivery zones', icon: Truck },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();

  // Every admin page renders through here, so this one check covers them all.
  // A signed-in customer is sent to the storefront, not to a sign-in form they
  // have already completed.
  if (!user) redirect('/admin/login');
  if (!canUseAdmin(user.role)) redirect('/');

  return (
    <div className="bg-caelens-bg flex min-h-dvh">
      {/* Coffee, joined to the top bar: together they frame the page in the
          brand colour while the work itself stays on off-white. */}
      <aside className="theme-dark bg-caelens-bg hidden w-60 shrink-0 border-r border-white/8 p-6 lg:block">
        <Link href="/admin" className="text-lg font-semibold tracking-[0.18em] text-white">
          CAELENS
        </Link>
        <p className="text-caelens-gold mt-1 text-[10px] tracking-[0.25em] uppercase">Dashboard</p>

        <nav className="mt-10 space-y-1">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="text-caelens-cream/65 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-white/5 hover:text-white"
            >
              <Icon className="size-4" strokeWidth={1.6} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Coffee, like the storefront header. */}
        <header className="theme-dark bg-caelens-bg flex items-center justify-between gap-4 border-b border-white/8 px-6 py-4 lg:px-10">
          <div className="min-w-0">
            <p className="truncate text-sm text-white">{user.email}</p>
            <p className="text-caelens-cream/45 text-xs">{user.role}</p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-caelens-cream/60 text-sm transition-colors hover:text-white"
            >
              View store
            </Link>
            <SignOutButton redirectTo="/admin/login" />
          </div>
        </header>

        <main className="px-6 py-10 lg:px-10">{children}</main>
      </div>
    </div>
  );
}

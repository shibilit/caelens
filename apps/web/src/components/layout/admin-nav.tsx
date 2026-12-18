'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Boxes,
  Image as ImageIcon,
  Images,
  LayoutDashboard,
  Mail,
  Megaphone,
  Receipt,
  RotateCcw,
  Send,
  ShieldCheck,
  Shirt,
  Tags,
  Ticket,
  Truck,
  Wallet,
} from 'lucide-react';

import { cn } from '@/lib/utils';

const NAV = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/orders', label: 'Orders', icon: Receipt },
  { href: '/admin/returns', label: 'Returns', icon: RotateCcw },
  { href: '/admin/payables', label: 'Supplier payables', icon: Wallet },
  { href: '/admin/products', label: 'Products', icon: Shirt },
  { href: '/admin/inventory', label: 'Inventory', icon: Boxes },
  { href: '/admin/catalogue', label: 'Categories & colours', icon: Tags },
  { href: '/admin/homepage', label: 'Homepage', icon: ImageIcon },
  { href: '/admin/banner', label: 'Banner photos', icon: Images },
  { href: '/admin/coupons', label: 'Coupons', icon: Ticket },
  { href: '/admin/announcements', label: 'Announcement bar', icon: Megaphone },
  { href: '/admin/subscribers', label: 'Newsletter', icon: Mail },
  { href: '/admin/campaigns', label: 'Campaigns', icon: Send },
  { href: '/admin/shipping', label: 'Delivery zones', icon: Truck },
  { href: '/admin/security', label: 'Security', icon: ShieldCheck },
];

/**
 * A section counts as current on its own page and on everything under it,
 * so an order's detail page still lights up Orders. Overview is the parent
 * of every route, so it only matches exactly.
 */
function isActive(pathname: string, href: string): boolean {
  if (href === '/admin') return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The dashboard sidebar's links, with the current section highlighted. */
export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="mt-10 space-y-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);

        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
              active
                ? 'bg-white/10 font-medium text-white'
                : 'text-caelens-muted hover:bg-white/5 hover:text-white',
            )}
          >
            {/* Gold edge on the current section, so it reads at a glance. */}
            {active && (
              <span
                aria-hidden
                className="bg-caelens-gold absolute top-2 bottom-2 left-0 w-0.5 rounded-full"
              />
            )}
            <Icon
              className={cn('size-4', active && 'text-caelens-gold')}
              strokeWidth={1.6}
              aria-hidden
            />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

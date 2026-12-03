import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Package } from 'lucide-react';
import { redirect } from 'next/navigation';
import { formatPaise } from '@caelens/shared';

import { ButtonLink } from '@/components/ui/button';
import { getSessionUser } from '@/features/auth/session';
import { getMyOrders } from '@/features/checkout/server';
import { STATUS_LABELS } from '@/features/checkout/types';

export const metadata: Metadata = {
  title: 'Your orders',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function AccountOrdersPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login?next=/account/orders');

  const orders = await getMyOrders();

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-6 pt-36 pb-24">
      <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Your account</p>
      <h1 className="mt-4 text-4xl font-semibold text-white">Orders</h1>

      {orders.length === 0 ? (
        <div className="mt-12 space-y-6">
          <p className="text-caelens-cream/55 text-sm">You have not ordered anything yet.</p>
          <ButtonLink href="/shop">Start shopping</ButtonLink>
        </div>
      ) : (
        <ul className="mt-12 space-y-4">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/orders/${order.orderNumber}`}
                className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition-colors hover:border-white/25"
              >
                <div className="bg-caelens-surface relative size-16 shrink-0 overflow-hidden rounded-lg">
                  {order.firstItemImageUrl ? (
                    <Image
                      src={order.firstItemImageUrl}
                      alt=""
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  ) : (
                    <Package
                      className="text-caelens-cream/20 absolute inset-0 m-auto size-6"
                      aria-hidden
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-caelens-cream/45 font-mono text-xs">{order.orderNumber}</p>
                  <p className="mt-1 truncate text-sm text-white">
                    {order.firstItemName}
                    {order.itemCount > 1 ? ` and ${order.itemCount - 1} more` : ''}
                  </p>
                  <p className="text-caelens-cream/45 mt-1 text-xs">
                    {new Date(order.placedAt).toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                    {' · '}
                    {STATUS_LABELS[order.status]}
                  </p>
                </div>

                <p className="text-sm text-white">{formatPaise(order.totalPaise)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

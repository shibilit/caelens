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
import { formatDate } from '@/lib/format';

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
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-6 pt-[calc(var(--header-h)+3rem)] pb-24">
      <p className="eyebrow text-caelens-muted">Your account</p>
      <h1 className="mt-4 text-4xl text-white lg:text-5xl">Orders</h1>

      {orders.length === 0 ? (
        <div className="mt-12 space-y-6">
          <p className="text-caelens-muted text-sm">You have not ordered anything yet.</p>
          <ButtonLink href="/shop">Start shopping</ButtonLink>
        </div>
      ) : (
        <ul className="border-caelens-line mt-12 border-t">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/orders/${order.orderNumber}`}
                className="border-caelens-line hover:bg-caelens-surface flex items-center gap-5 border-b py-5 transition-colors"
              >
                <div className="bg-caelens-surface relative h-20 w-16 shrink-0 overflow-hidden">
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
                  <p className="text-caelens-muted font-mono text-xs">{order.orderNumber}</p>
                  <p className="mt-1 truncate text-sm text-white">
                    {order.firstItemName}
                    {order.itemCount > 1 ? ` and ${order.itemCount - 1} more` : ''}
                  </p>
                  <p className="text-caelens-muted mt-1 text-xs">
                    {formatDate(order.placedAt)}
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

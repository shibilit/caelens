import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { OrderDetail } from '@/features/checkout/components/order-detail';
import { getMyOrder, getTrackedOrder } from '@/features/checkout/server';

export const metadata: Metadata = {
  title: 'Your order',
  // An order page is nobody's business but the customer's.
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/**
 * One order, reachable two ways.
 *
 * A signed-in customer is served their own order by number. A guest arrives
 * with the tracking token from their confirmation link, which is the only
 * thing that proves the order is theirs — so the token is tried first and the
 * session second, and the same page renders either way.
 */
export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ token?: string; placed?: string }>;
}) {
  const [{ orderNumber }, query] = await Promise.all([params, searchParams]);

  const order = query.token
    ? await getTrackedOrder(query.token)
    : await getMyOrder(decodeURIComponent(orderNumber).toUpperCase());

  if (!order) notFound();

  return (
    <main className="mx-auto min-h-dvh w-full max-w-5xl px-6 pt-[calc(var(--header-h)+3rem)] pb-24">
      <Link
        href="/account/orders"
        className="text-caelens-muted hover:text-caelens-cream text-xs transition-colors"
      >
        ← All orders
      </Link>

      <div className="mt-8">
        <OrderDetail
          order={order}
          // A fresh order is the one the shopper has just been redirected to.
          isNew={Boolean(query.token) || query.placed === '1'}
          trackingToken={query.token}
          // Reached by session, not by token: this is the customer's own order.
          canRequestReturn={!query.token}
        />
      </div>
    </main>
  );
}

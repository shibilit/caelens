import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Package } from 'lucide-react';
import { formatPaise } from '@caelens/shared';

import { getAdminOrders, getOrderCounts } from '@/features/admin-orders/server';
import {
  PAYMENT_STATUS_LABELS,
  STATUS_LABELS,
  type OrderStatus,
  type PaymentStatus,
} from '@/features/checkout/types';
import { cn } from '@/lib/utils';
import { formatDayMonth } from '@/lib/format';

export const metadata: Metadata = { title: 'Orders' };
export const dynamic = 'force-dynamic';

const STATUS_TONE: Record<OrderStatus, string> = {
  PENDING: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  CONFIRMED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  PROCESSING: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  DISPATCHED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  DELIVERED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  CANCELLED: 'border-caelens-line bg-white/5 text-caelens-muted',
  RETURNED: 'border-caelens-line bg-white/5 text-caelens-muted',
};

const FILTERS: Array<{ label: string; status?: OrderStatus }> = [
  { label: 'All' },
  { label: 'Awaiting payment', status: 'PENDING' },
  { label: 'Confirmed', status: 'CONFIRMED' },
  { label: 'Being prepared', status: 'PROCESSING' },
  { label: 'On its way', status: 'DISPATCHED' },
  { label: 'Delivered', status: 'DELIVERED' },
  { label: 'Cancelled', status: 'CANCELLED' },
];

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const query = await searchParams;
  const page = Number.parseInt(query.page ?? '1', 10) || 1;

  const [orders, counts] = await Promise.all([
    getAdminOrders({ q: query.q, status: query.status, page }),
    getOrderCounts(),
  ]);

  return (
    <div className="max-w-6xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Orders</h1>
        <p className="text-caelens-muted mt-2 max-w-2xl text-sm">
          Newest first. Open one to move it along, record a cash payment, or cancel it and give the
          stock back.
        </p>
      </div>

      {counts && (
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Need attention" value={String(counts.needingAttention)} />
          <Stat label="Awaiting payment" value={String(counts.awaitingPayment)} />
          <Stat label="On its way" value={String(counts.byStatus.DISPATCHED)} />
          <Stat
            label="Collected"
            value={formatPaise(counts.collectedPaise)}
            hint="Money actually received, not promised."
          />
        </dl>
      )}

      <form className="flex flex-wrap gap-3" action="/admin/orders">
        <input
          type="search"
          name="q"
          defaultValue={query.q ?? ''}
          placeholder="Order number, email, phone or name"
          aria-label="Search orders"
          className="placeholder:text-caelens-cream/30 focus:border-caelens-gold/60 focus:ring-caelens-gold/40 border-caelens-line w-full max-w-sm rounded-xl border bg-white/[0.04] px-4 py-2.5 text-sm text-white focus:ring-2 focus:outline-none"
        />
        {query.status && <input type="hidden" name="status" value={query.status} />}
        <button
          type="submit"
          className="rounded-pill border border-white/20 px-5 py-2.5 text-sm text-white transition-colors hover:border-white/40"
        >
          Search
        </button>
      </form>

      <nav className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => {
          const params = new URLSearchParams();
          if (query.q) params.set('q', query.q);
          if (filter.status) params.set('status', filter.status);
          const active = (query.status ?? '') === (filter.status ?? '');

          return (
            <Link
              key={filter.label}
              href={`/admin/orders${params.toString() ? `?${params.toString()}` : ''}`}
              className={cn(
                'rounded-pill border px-4 py-1.5 text-xs transition-colors',
                active
                  ? 'border-caelens-gold/50 text-caelens-gold'
                  : 'text-caelens-muted border-caelens-line hover:border-white/30',
              )}
            >
              {filter.label}
              {/* Counts are of every order, so they would contradict a
                  filtered list — "Confirmed (5)" above a single result. */}
              {filter.status && counts && !query.q ? ` (${counts.byStatus[filter.status]})` : ''}
            </Link>
          );
        })}
      </nav>

      {orders.items.length === 0 ? (
        <p className="text-caelens-muted border-caelens-line rounded-2xl border border-dashed p-12 text-center text-sm">
          No orders match.
        </p>
      ) : (
        <ul className="space-y-3">
          {orders.items.map((order) => (
            <li key={order.id}>
              <Link
                href={`/admin/orders/${order.id}`}
                className="bg-caelens-surface/40 border-caelens-line flex flex-wrap items-center gap-5 rounded-2xl border p-5 transition-colors hover:border-white/25"
              >
                <div className="bg-caelens-bg relative size-14 shrink-0 overflow-hidden rounded-lg">
                  {order.firstItemImageUrl ? (
                    <Image
                      src={order.firstItemImageUrl}
                      alt=""
                      fill
                      sizes="56px"
                      className="object-cover"
                    />
                  ) : (
                    <Package
                      className="text-caelens-cream/20 absolute inset-0 m-auto size-5"
                      aria-hidden
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-white">{order.orderNumber}</span>
                    <span
                      className={cn(
                        'rounded-pill border px-2 py-0.5 text-[10px] tracking-wide uppercase',
                        STATUS_TONE[order.status],
                      )}
                    >
                      {STATUS_LABELS[order.status]}
                    </span>
                    {order.deliverySpeed === 'EXPRESS' && (
                      <span className="bg-caelens-ink text-caelens-light px-2 py-0.5 text-[10px] tracking-wide uppercase">
                        Express
                      </span>
                    )}
                    {order.paymentMethod === 'COD' && order.status === 'CONFIRMED' && (
                      <span className="border-caelens-ink border px-2 py-0.5 text-[10px] tracking-wide uppercase">
                        Call to confirm
                      </span>
                    )}
                    {order.isGuest && (
                      <span className="text-caelens-muted rounded-pill border-caelens-line border px-2 py-0.5 text-[10px] tracking-wide uppercase">
                        Guest
                      </span>
                    )}
                  </p>

                  <p className="text-caelens-muted mt-1 truncate text-sm">
                    {order.customerName} · {order.city}
                  </p>
                  <p className="text-caelens-muted mt-0.5 truncate text-xs">
                    {order.firstItemName}
                    {order.itemCount > 1 ? ` and ${order.itemCount - 1} more` : ''}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-sm text-white">{formatPaise(order.totalPaise)}</p>
                  <p className="text-caelens-muted mt-0.5 text-xs">
                    {PAYMENT_STATUS_LABELS[order.paymentStatus as PaymentStatus]}
                    {order.paymentMethod === 'COD' ? ' · COD' : ''}
                  </p>
                  <p className="text-caelens-cream/30 mt-0.5 text-xs">
                    {formatDayMonth(order.placedAt)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {orders.meta.totalPages > 1 && (
        <nav className="flex items-center justify-between text-sm">
          <PageLink query={query} page={page - 1} disabled={page <= 1} label="Previous" />
          <span className="text-caelens-muted text-xs">
            Page {orders.meta.page} of {orders.meta.totalPages}
          </span>
          <PageLink
            query={query}
            page={page + 1}
            disabled={!orders.meta.hasNextPage}
            label="Next"
          />
        </nav>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-caelens-surface/40 border-caelens-line rounded-2xl border p-5">
      <dt className="text-caelens-muted text-xs tracking-wide">{label}</dt>
      <dd className="mt-2 text-2xl font-semibold text-white">{value}</dd>
      {hint && <p className="text-caelens-cream/30 mt-1 text-[11px]">{hint}</p>}
    </div>
  );
}

function PageLink({
  query,
  page,
  disabled,
  label,
}: {
  query: { q?: string; status?: string };
  page: number;
  disabled: boolean;
  label: string;
}) {
  if (disabled) {
    return <span className="text-caelens-cream/20 text-xs">{label}</span>;
  }

  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.status) params.set('status', query.status);
  if (page > 1) params.set('page', String(page));

  return (
    <Link
      href={`/admin/orders${params.toString() ? `?${params.toString()}` : ''}`}
      className="text-caelens-muted text-xs transition-colors hover:text-white"
    >
      {label}
    </Link>
  );
}

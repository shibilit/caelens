'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Package, Truck } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button, ButtonLink } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { CheckoutError, cancelOrder, cancelTrackedOrder } from '@/features/checkout/client';
import { PayNow } from '@/features/checkout/components/pay-now';
import { RequestReturn } from '@/features/checkout/components/request-return';
import {
  PAYMENT_STATUS_LABELS,
  STATUS_LABELS,
  type Order,
  type OrderStatus,
} from '@/features/checkout/types';
import { cn } from '@/lib/utils';

const STATUS_TONE: Record<OrderStatus, string> = {
  PENDING: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  CONFIRMED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  PROCESSING: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  DISPATCHED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  DELIVERED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  CANCELLED: 'border-white/15 bg-white/5 text-caelens-cream/55',
  RETURNED: 'border-white/15 bg-white/5 text-caelens-cream/55',
};

/**
 * One order, for the customer.
 *
 * Doubles as the confirmation page: landing here straight after checkout is
 * the same view as coming back to it a week later, so there is one page to
 * get right rather than two that drift.
 */
export function OrderDetail({
  order: initial,
  isNew = false,
  trackingToken,
  canRequestReturn = false,
}: {
  order: Order;
  /** True right after placing it, which changes only the words at the top. */
  isNew?: boolean;
  /** Present for a guest, so the link back to this page keeps working. */
  trackingToken?: string;
  /**
   * Only for a signed-in customer viewing their own order: a return is filed
   * against an account. A guest — by token or by order-number lookup — is
   * told by the return policy to email instead.
   */
  canRequestReturn?: boolean;
}) {
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onCancel() {
    setError(null);
    setCancelling(true);

    try {
      // A guest has no session to prove the order is theirs; holding the
      // tracking token is what does.
      setOrder(
        trackingToken
          ? await cancelTrackedOrder(trackingToken)
          : await cancelOrder(order.orderNumber),
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof CheckoutError ? err.message : 'Could not cancel this order.');
    } finally {
      setCancelling(false);
    }
  }

  const address = order.shippingAddress;

  return (
    <div className="space-y-10">
      {isNew && (
        <div className="flex items-start gap-4 rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.07] p-6">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-300" aria-hidden />
          <div>
            <p className="font-medium text-white">Thank you — your order is in.</p>
            <p className="text-caelens-cream/60 mt-1 text-sm">
              We have sent a confirmation to {order.contactEmail}.
              {trackingToken ? ' Keep this page bookmarked to follow it.' : ''}
            </p>
          </div>
        </div>
      )}

      {error && <Alert tone="error">{error}</Alert>}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-caelens-cream/45 font-mono text-xs">{order.orderNumber}</p>
          <h1 className="mt-2 text-3xl font-semibold text-white">{STATUS_LABELS[order.status]}</h1>
          <p className="text-caelens-cream/50 mt-1 text-sm">
            Placed{' '}
            {new Date(order.placedAt).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <span
            className={cn(
              'rounded-pill border px-3 py-1 text-[11px] tracking-wide uppercase',
              STATUS_TONE[order.status],
            )}
          >
            {STATUS_LABELS[order.status]}
          </span>
          <span className="text-caelens-cream/45 text-xs">
            {PAYMENT_STATUS_LABELS[order.paymentStatus]}
            {order.paymentMethod === 'COD' ? ' · cash on delivery' : ''}
          </span>
        </div>
      </header>

      {order.status === 'CANCELLED' && order.cancellationReason && (
        <Alert tone="info">{order.cancellationReason}</Alert>
      )}

      {order.status !== 'CANCELLED' &&
        order.estimatedMinDays !== null &&
        order.estimatedMaxDays !== null && (
          <p className="text-caelens-cream/60 flex items-center gap-2 text-sm">
            <Truck className="size-4" aria-hidden />
            Arriving in {order.estimatedMinDays}–{order.estimatedMaxDays} days
          </p>
        )}

      <div className="grid gap-10 lg:grid-cols-[1fr_320px] lg:gap-14">
        <section className="space-y-6">
          <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Items</h2>

          <ul className="divide-y divide-white/8">
            {order.items.map((item) => (
              <li key={item.id} className="flex gap-4 py-4">
                <div className="bg-caelens-surface relative size-16 shrink-0 overflow-hidden rounded-lg">
                  {item.imageUrl ? (
                    <Image src={item.imageUrl} alt="" fill sizes="64px" className="object-cover" />
                  ) : (
                    <Package
                      className="text-caelens-cream/20 absolute inset-0 m-auto size-6"
                      aria-hidden
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <Link
                    href={`/products/${item.productSlug}`}
                    className="text-sm text-white hover:underline"
                  >
                    {item.productName}
                  </Link>
                  <p className="text-caelens-cream/45 mt-1 text-xs">
                    {item.size} · {item.colorName} · ×{item.quantity}
                  </p>
                  <p className="text-caelens-cream/35 mt-0.5 font-mono text-[11px]">{item.sku}</p>
                </div>

                <p className="text-caelens-cream/80 text-sm">{formatPaise(item.lineTotalPaise)}</p>
              </li>
            ))}
          </ul>

          {order.events.length > 0 && (
            <>
              <h2 className="text-caelens-gold pt-4 text-xs tracking-[0.2em] uppercase">
                Progress
              </h2>
              <ol className="space-y-3">
                {order.events.map((event) => (
                  <li key={event.id} className="flex gap-3 text-sm">
                    <span className="bg-caelens-gold/50 mt-1.5 size-1.5 shrink-0 rounded-full" />
                    <div>
                      <p className="text-caelens-cream/80">{event.message}</p>
                      <p className="text-caelens-cream/35 text-xs">
                        {new Date(event.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>

        <aside className="h-fit space-y-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <div>
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Delivering to</h2>
            <address className="text-caelens-cream/70 mt-3 text-sm not-italic">
              <span className="block text-white">{address.fullName}</span>
              {[address.line1, address.line2, address.landmark].filter(Boolean).map((part) => (
                <span key={part} className="block">
                  {part}
                </span>
              ))}
              <span className="block">
                {address.city}, {address.state} {address.postalCode}
              </span>
              <span className="text-caelens-cream/45 mt-1 block">{address.phone}</span>
            </address>
          </div>

          <dl className="space-y-2 border-t border-white/8 pt-4 text-sm">
            <Row label="Subtotal" value={formatPaise(order.totals.subtotalPaise)} />
            <Row
              label="Delivery"
              value={
                order.totals.shippingPaise === 0 ? 'Free' : formatPaise(order.totals.shippingPaise)
              }
            />
            {order.totals.codFeePaise > 0 && (
              <Row label="Cash handling" value={formatPaise(order.totals.codFeePaise)} />
            )}
            {order.totals.discountPaise > 0 && (
              <Row
                label={order.couponCode ? `Coupon ${order.couponCode}` : 'Discount'}
                value={`−${formatPaise(order.totals.discountPaise)}`}
              />
            )}
          </dl>

          <div className="flex items-baseline justify-between border-t border-white/8 pt-4">
            <span className="text-sm text-white">Total</span>
            <span className="text-lg font-semibold text-white">
              {formatPaise(order.totals.totalPaise)}
            </span>
          </div>

          {order.paymentMethod === 'PREPAID' &&
            order.paymentStatus === 'PENDING' &&
            order.status !== 'CANCELLED' && (
              <PayNow orderNumber={order.orderNumber} amountPaise={order.totals.totalPaise} />
            )}

          {/* A guest has no account to file a return against; the return
              policy tells them to email instead. */}
          {order.status === 'DELIVERED' && canRequestReturn && (
            <RequestReturn orderNumber={order.orderNumber} items={order.items} />
          )}

          {order.isCancellable && (
            <Button
              variant="outline"
              className="w-full"
              disabled={cancelling}
              onClick={() => void onCancel()}
            >
              {cancelling && <Spinner />}
              Cancel this order
            </Button>
          )}

          <ButtonLink href="/shop" variant="ghost" className="w-full justify-center">
            Continue shopping
          </ButtonLink>
        </aside>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-caelens-cream/55">{label}</dt>
      <dd className="text-caelens-cream/85">{value}</dd>
    </div>
  );
}

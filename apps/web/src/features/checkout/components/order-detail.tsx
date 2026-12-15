'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button, ButtonLink } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  CheckoutError,
  cancelOrder,
  cancelTrackedOrder,
  fetchOrder,
  fetchTrackedOrder,
} from '@/features/checkout/client';
import { OrderTimeline } from '@/features/checkout/components/order-timeline';
import { PayNow } from '@/features/checkout/components/pay-now';
import { RequestReturn } from '@/features/checkout/components/request-return';
import { PAYMENT_STATUS_LABELS, STATUS_LABELS, type Order } from '@/features/checkout/types';
import { formatDate, formatDateTime } from '@/lib/format';
import { demoPhoto } from '@/lib/demo-photos';

/** How often an order still on its way is asked about again. */
const REFRESH_MS = 60_000;

/** Nothing more will happen to these, so there is nothing to ask. */
const FINISHED: ReadonlyArray<Order['status']> = ['DELIVERED', 'CANCELLED', 'RETURNED'];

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
  refresh,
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
  /** How to ask for this order again, where the page reached it another way. */
  refresh?: () => Promise<Order>;
}) {
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  // Kept current without the page being reloaded, so the newest function is
  // held here instead of restarting the timer whenever the parent re-renders.
  const ask = useRef<() => Promise<Order>>(null);
  useEffect(() => {
    ask.current =
      refresh ??
      (trackingToken
        ? () => fetchTrackedOrder(trackingToken)
        : () => fetchOrder(order.orderNumber));
  });

  const live = !FINISHED.includes(order.status);

  useEffect(() => {
    if (!live) return;

    const timer = setInterval(() => {
      // A tab nobody is looking at has no need to keep asking.
      if (document.visibilityState !== 'visible') return;

      ask
        .current?.()
        .then((next) => {
          setOrder(next);
          setCheckedAt(new Date());
        })
        // A missed check leaves what was last known on screen.
        .catch(() => {});
    }, REFRESH_MS);

    return () => clearInterval(timer);
  }, [live]);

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
            <p className="text-caelens-muted mt-1 text-sm">
              We have sent a confirmation to {order.contactEmail}.
              {trackingToken ? ' Keep this page bookmarked to follow it.' : ''}
            </p>
          </div>
        </div>
      )}

      {error && <Alert tone="error">{error}</Alert>}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-caelens-muted font-mono text-xs">{order.orderNumber}</p>
          <h1 className="mt-2 text-3xl font-semibold text-white">{STATUS_LABELS[order.status]}</h1>
          <p className="text-caelens-muted mt-1 text-sm">Placed {formatDate(order.placedAt)}</p>
          <p className="mt-3 text-sm font-medium">{arrivalLine(order)}</p>
          {live && order.paymentMethod === 'COD' && order.totals.totalPaise > order.paidPaise && (
            <p className="bg-caelens-surface mt-2 px-3 py-2 text-sm">
              Please keep {formatPaise(order.totals.totalPaise - order.paidPaise)} ready in cash,
              and your phone switched on for the courier.
            </p>
          )}
          {order.tracking.courierName || order.tracking.trackingNumber ? (
            <p className="text-caelens-muted mt-1 text-sm">
              {order.tracking.courierName ? `Sent with ${order.tracking.courierName}` : 'Sent'}
              {order.tracking.trackingNumber
                ? ` · Tracking number ${order.tracking.trackingNumber}`
                : ''}
              {isWebAddress(order.tracking.trackingUrl) && (
                <>
                  {' · '}
                  <a
                    href={order.tracking.trackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    Follow on the courier&rsquo;s site
                  </a>
                </>
              )}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col items-end gap-2">
          {order.deliverySpeed === 'EXPRESS' && (
            <span className="bg-caelens-ink text-caelens-light px-3 py-1 text-[11px] tracking-wide uppercase">
              Express delivery
            </span>
          )}
          <span className="text-caelens-muted text-xs">
            {PAYMENT_STATUS_LABELS[order.paymentStatus]}
            {order.paymentMethod === 'COD' ? ' · cash on delivery' : ''}
          </span>
        </div>
      </header>

      {order.status === 'CANCELLED' && order.cancellationReason && (
        <Alert tone="info">{order.cancellationReason}</Alert>
      )}

      <div className="grid gap-10 lg:grid-cols-[1fr_320px] lg:gap-14">
        <section className="space-y-6">
          <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Progress</h2>
          <OrderTimeline order={order} />
          {live && (
            <p className="text-caelens-muted text-xs">
              This page checks for updates every minute.
              {checkedAt ? ` Last checked ${formatDateTime(checkedAt)}.` : ''}
            </p>
          )}

          <h2 className="text-caelens-gold pt-4 text-xs tracking-[0.2em] uppercase">Items</h2>

          <ul className="divide-caelens-line divide-y">
            {order.items.map((item) => (
              <li key={item.id} className="flex gap-4 py-4">
                <div className="bg-caelens-surface relative size-16 shrink-0 overflow-hidden rounded-lg">
                  <Image
                    src={item.imageUrl ?? demoPhoto(item.productName)}
                    alt=""
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <Link
                    href={`/products/${item.productSlug}`}
                    className="text-sm text-white hover:underline"
                  >
                    {item.productName}
                  </Link>
                  <p className="text-caelens-muted mt-1 text-xs">
                    {item.size} · {item.colorName} · ×{item.quantity}
                  </p>
                  <p className="text-caelens-muted mt-0.5 font-mono text-[11px]">{item.sku}</p>
                </div>

                <p className="text-caelens-cream/80 text-sm">{formatPaise(item.lineTotalPaise)}</p>
              </li>
            ))}
          </ul>
        </section>

        <aside className="border-caelens-line bg-caelens-surface h-fit space-y-6 rounded-2xl border p-6">
          <div>
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Delivering to</h2>
            <address className="text-caelens-muted mt-3 text-sm not-italic">
              <span className="block text-white">{address.fullName}</span>
              {[address.line1, address.line2, address.landmark].filter(Boolean).map((part) => (
                <span key={part} className="block">
                  {part}
                </span>
              ))}
              <span className="block">
                {address.city}, {address.state} {address.postalCode}
              </span>
              <span className="text-caelens-muted mt-1 block">{address.phone}</span>
            </address>
          </div>

          <dl className="border-caelens-line space-y-2 border-t pt-4 text-sm">
            <Row label="Subtotal" value={formatPaise(order.totals.subtotalPaise)} />
            <Row
              label={order.deliverySpeed === 'EXPRESS' ? 'Express delivery' : 'Delivery'}
              value={
                order.totals.shippingPaise === 0 ? 'Free' : formatPaise(order.totals.shippingPaise)
              }
            />
            {order.totals.codFeePaise > 0 && (
              <Row label="Cash on delivery charge" value={formatPaise(order.totals.codFeePaise)} />
            )}
            {order.totals.discountPaise > 0 && (
              <Row
                label={order.couponCode ? `Coupon ${order.couponCode}` : 'Discount'}
                value={`−${formatPaise(order.totals.discountPaise)}`}
              />
            )}
          </dl>

          <div className="border-caelens-line flex items-baseline justify-between border-t pt-4">
            <span className="text-sm text-white">Total</span>
            <span className="text-lg font-semibold text-white">
              {formatPaise(order.totals.totalPaise)}
            </span>
          </div>

          {order.paymentMethod === 'PREPAID' &&
            order.paymentStatus === 'PENDING' &&
            order.status !== 'CANCELLED' && (
              <PayNow
                orderNumber={order.orderNumber}
                amountPaise={order.totals.totalPaise}
                trackingToken={trackingToken}
                contactEmail={order.contactEmail}
              />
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

/** The one line a customer is looking for: when is it coming. */
function arrivalLine(order: Order): string {
  const { tracking, status, estimatedMinDays: min, estimatedMaxDays: max } = order;

  if (status === 'CANCELLED') return 'This order was cancelled.';
  if (status === 'RETURNED') return 'This order was returned.';
  if (status === 'DELIVERED') {
    return tracking.deliveredAt ? `Delivered on ${formatDate(tracking.deliveredAt)}` : 'Delivered';
  }
  if (tracking.expectedAt) return `Expected by ${formatDate(tracking.expectedAt)}`;
  if (min === null || max === null) return 'We will email you when it is sent.';

  return tracking.shippedAt
    ? `Usually ${min}–${max} days from ${formatDate(tracking.shippedAt)}, when it was sent`
    : `Usually arrives ${min}–${max} days after it is sent`;
}

/** Only ever link to a web page, whatever was typed into the dashboard. */
function isWebAddress(url: string | null): url is string {
  return url !== null && /^https?:\/\//i.test(url);
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-caelens-muted">{label}</dt>
      <dd className="text-caelens-cream/85">{value}</dd>
    </div>
  );
}

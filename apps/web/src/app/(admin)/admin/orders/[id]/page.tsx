import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatPaise } from '@caelens/shared';

import { OrderActions } from '@/features/admin-orders/components/order-actions';
import { getAdminOrder } from '@/features/admin-orders/server';
import { DispatchPanel } from '@/features/fulfilment/components/dispatch-panel';
import { getSuppliers, getUnpricedItems } from '@/features/fulfilment/server';
import { PAYMENT_STATUS_LABELS, STATUS_LABELS } from '@/features/checkout/types';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/format';

export const metadata: Metadata = { title: 'Order' };
export const dynamic = 'force-dynamic';

const RESERVATION_LABELS = {
  HELD: 'Holding stock',
  COMMITTED: 'Stock has left',
  RELEASED: 'Stock given back',
} as const;

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getAdminOrder(id);

  if (!order) notFound();

  const suppliers = await getSuppliers();

  // Which items this supplier has no cost price for, so the panel can warn
  // before a dispatch produces a payable nobody can settle.
  const unpriced =
    !order.dispatch && suppliers[0] ? await getUnpricedItems(order.id, suppliers[0].id) : [];

  const customerName = order.user
    ? [order.user.firstName, order.user.lastName].filter(Boolean).join(' ') || order.user.email
    : null;

  return (
    <div className="max-w-5xl space-y-10">
      <div>
        <Link
          href="/admin/orders"
          className="text-caelens-cream/45 hover:text-caelens-cream text-xs transition-colors"
        >
          ← All orders
        </Link>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-mono text-2xl font-semibold text-white">{order.orderNumber}</h1>
            <p className="text-caelens-cream/50 mt-1 text-sm">
              Placed {formatDateTime(order.placedAt)}
            </p>
          </div>

          <div className="flex flex-col items-end gap-1 text-sm">
            <span className="text-white">{STATUS_LABELS[order.status]}</span>
            <span className="text-caelens-cream/45 text-xs">
              {PAYMENT_STATUS_LABELS[order.paymentStatus]}
              {order.paymentMethod === 'COD' ? ' · cash on delivery' : ' · prepaid'}
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_320px] lg:gap-14">
        <div className="space-y-10">
          <section>
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Items</h2>

            <ul className="mt-4 divide-y divide-white/8">
              {order.items.map((item) => (
                <li key={item.id} className="flex gap-4 py-4">
                  <div className="bg-caelens-surface relative size-14 shrink-0 overflow-hidden rounded-lg">
                    {item.imageUrl && (
                      <Image
                        src={item.imageUrl}
                        alt=""
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white">{item.productName}</p>
                    <p className="text-caelens-cream/45 mt-1 text-xs">
                      {item.size} · {item.colorName} · ×{item.quantity}
                    </p>
                    <p className="text-caelens-cream/30 mt-0.5 font-mono text-[11px]">{item.sku}</p>
                  </div>

                  <p className="text-caelens-cream/80 text-sm">
                    {formatPaise(item.lineTotalPaise)}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Stock</h2>
            <p className="text-caelens-cream/40 mt-1 text-xs">
              Stock is held, not removed, until the order is dispatched.
            </p>

            <ul className="mt-4 space-y-2">
              {order.reservations.map((reservation) => (
                <li
                  key={reservation.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 px-4 py-3 text-xs"
                >
                  <span className="font-mono text-white">
                    {reservation.variant?.sku ?? reservation.variantId}
                  </span>
                  <span className="text-caelens-cream/60">×{reservation.quantity}</span>
                  <span
                    className={cn(
                      'rounded-pill border px-2 py-0.5 tracking-wide uppercase',
                      reservation.status === 'HELD'
                        ? 'border-amber-400/30 text-amber-200'
                        : reservation.status === 'COMMITTED'
                          ? 'border-emerald-400/30 text-emerald-200'
                          : 'text-caelens-cream/45 border-white/15',
                    )}
                  >
                    {RESERVATION_LABELS[reservation.status]}
                  </span>
                  {reservation.variant && (
                    <span className="text-caelens-cream/35">
                      {reservation.variant.stockQuantity} in stock
                    </span>
                  )}
                  {reservation.releaseReason && (
                    <span className="text-caelens-cream/35 w-full">
                      {reservation.releaseReason}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Timeline</h2>

            <ol className="mt-4 space-y-3">
              {order.events.map((event) => (
                <li key={event.id} className="flex gap-3 text-sm">
                  <span
                    className={cn(
                      'mt-1.5 size-1.5 shrink-0 rounded-full',
                      event.isCustomerVisible ? 'bg-caelens-gold/50' : 'bg-white/25',
                    )}
                  />
                  <div>
                    <p className="text-caelens-cream/80">{event.message}</p>
                    <p className="text-caelens-cream/30 text-xs">
                      {formatDateTime(event.createdAt)}
                      {event.isCustomerVisible ? '' : ' · staff only'}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="h-fit space-y-8">
          <section className="bg-caelens-surface/40 rounded-2xl border border-white/10 p-5">
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Customer</h2>

            <div className="text-caelens-cream/70 mt-3 space-y-1 text-sm">
              <p className="text-white">{customerName ?? order.shipFullName}</p>
              <p className="text-xs">{order.contactEmail}</p>
              <p className="text-xs">{order.contactPhone}</p>
              {!order.user && <p className="text-caelens-cream/35 text-xs">Guest — no account</p>}
            </div>

            <h3 className="text-caelens-cream/45 mt-5 text-xs tracking-wide">Delivering to</h3>
            <address className="text-caelens-cream/70 mt-2 text-xs not-italic">
              {[order.shipLine1, order.shipLine2, order.shipLandmark]
                .filter(Boolean)
                .map((part) => (
                  <span key={part} className="block">
                    {part}
                  </span>
                ))}
              <span className="block">
                {order.shipCity}, {order.shipState} {order.shipPostalCode}
              </span>
              {order.shippingZone && (
                <span className="text-caelens-cream/35 mt-1 block">
                  {order.shippingZone.name}
                  {order.estimatedMinDays !== null
                    ? ` · ${order.estimatedMinDays}–${order.estimatedMaxDays} days`
                    : ''}
                </span>
              )}
            </address>

            {order.customerNote && (
              <>
                <h3 className="text-caelens-cream/45 mt-5 text-xs tracking-wide">
                  Their instructions
                </h3>
                <p className="text-caelens-cream/70 mt-1 text-xs">{order.customerNote}</p>
              </>
            )}
          </section>

          <section className="bg-caelens-surface/40 rounded-2xl border border-white/10 p-5">
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Money</h2>

            <dl className="mt-3 space-y-2 text-sm">
              <Row label="Subtotal" value={formatPaise(order.subtotalPaise)} />
              {order.discountPaise > 0 && (
                <Row
                  label={order.couponCode ? `Coupon ${order.couponCode}` : 'Discount'}
                  value={`−${formatPaise(order.discountPaise)}`}
                />
              )}
              <Row
                label="Delivery"
                value={order.shippingPaise === 0 ? 'Free' : formatPaise(order.shippingPaise)}
              />
              {order.codFeePaise > 0 && (
                <Row label="Cash handling" value={formatPaise(order.codFeePaise)} />
              )}
            </dl>

            <div className="mt-3 flex justify-between border-t border-white/8 pt-3">
              <span className="text-sm text-white">Total</span>
              <span className="text-base font-semibold text-white">
                {formatPaise(order.totalPaise)}
              </span>
            </div>

            <div className="mt-1 flex justify-between text-xs">
              <span className="text-caelens-cream/45">Collected</span>
              <span
                className={cn(
                  order.paidPaise >= order.totalPaise
                    ? 'text-emerald-200'
                    : 'text-caelens-cream/60',
                )}
              >
                {formatPaise(order.paidPaise)}
              </span>
            </div>
          </section>

          <DispatchPanel
            orderId={order.id}
            orderStatus={order.status}
            suppliers={suppliers.filter((supplier) => supplier.isActive)}
            dispatch={order.dispatch}
            shipment={order.shipments[0] ?? null}
            unpricedCount={unpriced.length}
          />

          <section className="bg-caelens-surface/40 rounded-2xl border border-white/10 p-5">
            <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Actions</h2>
            <div className="mt-4">
              <OrderActions order={order} />
            </div>
          </section>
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

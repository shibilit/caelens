import Link from 'next/link';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { formatPaise } from '@caelens/shared';

import { Alert } from '@/components/ui/alert';
import type { Overview } from '@/features/admin-overview/types';
import { apiGetAsUser } from '@/features/auth/session';
import type { HeroAsset } from '@/features/homepage/types';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/**
 * The dashboard's first screen (PRD §5.1): what came in, what is waiting on
 * someone, what is owed, what is selling and what is running out.
 *
 * Every figure is the server's. "Sales" are orders not cancelled that are
 * cash on delivery or paid — an online order nobody paid for is not a sale.
 */
export default async function AdminOverviewPage() {
  const [overview, assets] = await Promise.all([
    apiGetAsUser<Overview>('/admin/overview'),
    apiGetAsUser<HeroAsset[]>('/admin/homepage/assets'),
  ]);

  const activeGarment = (assets ?? []).find((a) => a.kind === 'GARMENT' && a.isActive);
  const activeBackdrop = (assets ?? []).find((a) => a.kind === 'BACKDROP' && a.isActive);

  return (
    <div className="max-w-5xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Overview</h1>
        {overview && (
          <p className="text-caelens-cream/50 mt-2 text-sm">
            As of{' '}
            {new Date(overview.asOf).toLocaleString('en-IN', {
              timeZone: 'Asia/Kolkata',
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}
            . Today and this month are in India time.
          </p>
        )}
      </div>

      {!overview ? (
        <Alert tone="error">The figures could not be loaded. Refresh to try again.</Alert>
      ) : (
        <>
          {/* --- Sales ------------------------------------------------- */}
          <section aria-labelledby="sales-heading" className="space-y-4">
            <h2 id="sales-heading" className="sr-only">
              Sales
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Tile
                label="Sales this month"
                value={formatPaise(overview.sales.thisMonthPaise)}
                note={`${overview.orders.thisMonth} ${plural(overview.orders.thisMonth, 'order')}`}
                emphasis
              />
              <Tile
                label="Orders today"
                value={String(overview.orders.today)}
                href="/admin/orders"
              />
              <Tile
                label="Collected"
                value={formatPaise(overview.sales.collectedPaise)}
                note="Money received, all time"
              />
              <Tile
                label="Sales all time"
                value={formatPaise(overview.sales.allTimePaise)}
                note="Order value, COD or paid"
              />
            </div>
          </section>

          {/* --- Waiting on someone ------------------------------------ */}
          <section aria-labelledby="waiting-heading" className="space-y-4">
            <h2
              id="waiting-heading"
              className="text-caelens-gold text-xs tracking-[0.2em] uppercase"
            >
              Waiting on someone
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Tile
                label="To dispatch"
                value={String(overview.orders.awaitingDispatch)}
                note="Confirmed or being prepared"
                // The list filters one status at a time; this counts two.
                href="/admin/orders"
              />
              <Tile
                label="Awaiting payment"
                value={String(overview.orders.awaitingPayment)}
                note="Online orders not yet paid"
                href="/admin/orders?status=PENDING"
              />
              <Tile
                label="Open returns"
                value={String(overview.returns.open)}
                href="/admin/returns"
              />
              <Tile
                label="Owed to the supplier"
                value={formatPaise(overview.supplierPayables.owedNowPaise)}
                note={
                  overview.supplierPayables.awaitingDeliveryPaise > 0
                    ? `${formatPaise(overview.supplierPayables.awaitingDeliveryPaise)} more once delivered`
                    : 'Delivered and payable now'
                }
                href="/admin/payables"
              />
            </div>
          </section>

          {/* --- Fulfilment and money back ----------------------------- */}
          <section aria-labelledby="done-heading" className="space-y-4">
            <h2 id="done-heading" className="text-caelens-gold text-xs tracking-[0.2em] uppercase">
              Delivered and refunded
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label="Delivered" value={String(overview.orders.delivered)} note="All time" />
              <Tile
                label="Refunded"
                value={formatPaise(overview.refunds.processedPaise)}
                note={`${overview.refunds.processedCount} ${plural(overview.refunds.processedCount, 'refund')}`}
              />
              <Tile
                label="Refunds pending"
                value={String(overview.refunds.pendingCount)}
                note={
                  overview.refunds.failedCount > 0
                    ? `${overview.refunds.failedCount} failed — check the order`
                    : 'With the payment provider'
                }
                warn={overview.refunds.failedCount > 0}
              />
              <Tile
                label="Withheld from the supplier"
                value={formatPaise(overview.supplierPayables.onHoldPaise)}
                note="Payables on hold"
              />
            </div>
          </section>

          {/* --- Selling and running out ------------------------------- */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section
              aria-labelledby="best-heading"
              className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6"
            >
              <h2
                id="best-heading"
                className="text-caelens-gold text-xs tracking-[0.2em] uppercase"
              >
                Best sellers · last 30 days
              </h2>

              {overview.bestSellers.length === 0 ? (
                <p className="text-caelens-cream/50 mt-4 text-sm">
                  Nothing sold in the last 30 days.
                </p>
              ) : (
                <ol className="mt-5 space-y-4">
                  {overview.bestSellers.map((row) => {
                    const top = overview.bestSellers[0]!.units;
                    return (
                      <li key={row.productId}>
                        <div className="flex items-baseline justify-between gap-4 text-sm">
                          <Link
                            href={`/admin/products/${row.productId}`}
                            className="truncate text-white hover:underline"
                          >
                            {row.name}
                          </Link>
                          <span className="text-caelens-cream/70 shrink-0 tabular-nums">
                            {row.units} sold · {formatPaise(row.revenuePaise)}
                          </span>
                        </div>
                        {/* Length against the top seller; the figure beside it is the value. */}
                        <div aria-hidden className="mt-1.5 h-1 rounded-full bg-white/8">
                          <div
                            className="bg-caelens-gold h-1 rounded-full"
                            style={{ width: `${Math.max(4, (row.units / top) * 100)}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <section
              aria-labelledby="stock-heading"
              className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6"
            >
              <div className="flex items-baseline justify-between gap-4">
                <h2
                  id="stock-heading"
                  className="text-caelens-gold text-xs tracking-[0.2em] uppercase"
                >
                  Low stock
                </h2>
                <Link
                  href="/admin/inventory"
                  className="text-caelens-gold group inline-flex items-center gap-1.5 text-xs hover:underline"
                >
                  All of it
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>

              {overview.lowStock.length === 0 ? (
                <p className="text-caelens-cream/50 mt-4 text-sm">
                  Every size is above its threshold.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-white/8">
                  {overview.lowStock.map((row) => (
                    <li
                      key={row.variantId}
                      className="flex items-center justify-between gap-4 py-2.5"
                    >
                      <div className="min-w-0 text-sm">
                        <Link
                          href={`/admin/products/${row.productId}`}
                          className="block truncate text-white hover:underline"
                        >
                          {row.productName}
                        </Link>
                        <span className="text-caelens-cream/50 text-xs">
                          {row.colorName} · {row.size} ·{' '}
                          <span className="font-mono">{row.sku}</span>
                        </span>
                      </div>
                      <span
                        className={cn(
                          'flex shrink-0 items-center gap-1.5 text-xs',
                          row.stockQuantity === 0 ? 'text-red-300' : 'text-amber-300',
                        )}
                      >
                        {row.stockQuantity === 0 && (
                          <AlertTriangle className="size-3.5" aria-hidden />
                        )}
                        {row.stockQuantity === 0
                          ? 'Out of stock'
                          : `${row.stockQuantity} left of ${row.lowStockThreshold}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* --- Homepage ---------------------------------------------------- */}
      <section className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Homepage hero</h2>
          <Link
            href="/admin/homepage"
            className="text-caelens-gold group inline-flex items-center gap-1.5 text-xs hover:underline"
          >
            Manage
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-caelens-cream/50 text-xs">Garment</dt>
            <dd className="truncate text-white">
              {activeGarment ? activeGarment.name : 'Bundled image'}
            </dd>
          </div>
          <div>
            <dt className="text-caelens-cream/50 text-xs">Backdrop</dt>
            <dd className="truncate text-white">
              {activeBackdrop ? activeBackdrop.name : 'Bundled image'}
            </dd>
          </div>
          <div>
            <dt className="text-caelens-cream/50 text-xs">Library</dt>
            <dd className="text-white">
              {(assets ?? []).length} {plural((assets ?? []).length, 'image')}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

function plural(count: number, word: string): string {
  return count === 1 ? word : `${word}s`;
}

/**
 * One headline figure. A tile with somewhere to go is a link, so the number
 * that says "3 to dispatch" is also the way to them.
 */
function Tile({
  label,
  value,
  note,
  href,
  emphasis,
  warn,
}: {
  label: string;
  value: string;
  note?: string;
  href?: string;
  emphasis?: boolean;
  warn?: boolean;
}) {
  const body = (
    <>
      <p className="text-caelens-cream/60 text-sm">{label}</p>
      <p
        className={cn(
          'mt-2 font-semibold tracking-tight text-white tabular-nums',
          emphasis ? 'text-3xl' : 'text-2xl',
        )}
      >
        {value}
      </p>
      {note && (
        <p
          className={cn(
            'mt-1 flex items-center gap-1.5 text-xs',
            warn ? 'text-amber-300' : 'text-caelens-cream/45',
          )}
        >
          {warn && <AlertTriangle className="size-3.5" aria-hidden />}
          {note}
        </p>
      )}
    </>
  );

  const frame = cn(
    'bg-caelens-surface/50 block rounded-2xl border p-5',
    emphasis ? 'border-caelens-gold/40' : 'border-white/10',
  );

  return href ? (
    <Link href={href} className={cn(frame, 'hover:border-caelens-gold/50 transition-colors')}>
      {body}
    </Link>
  ) : (
    <div className={frame}>{body}</div>
  );
}

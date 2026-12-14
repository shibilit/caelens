'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatPaise } from '@caelens/shared';
import { useMemo, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import {
  PAYABLE_LABELS,
  type Payable,
  type PayableStatus,
  type PayableSummary,
  type Settlement,
} from '@/features/fulfilment/types';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/format';

const TONE: Record<PayableStatus, string> = {
  PENDING: 'border-caelens-line bg-white/5 text-caelens-muted',
  ELIGIBLE: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  ON_HOLD: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  SETTLED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  CANCELLED: 'border-caelens-line bg-white/5 text-caelens-muted',
};

/**
 * What CAELENS owes, and the run that pays it.
 *
 * Only eligible payables can be selected. The rule behind that is the whole
 * reason this page exists: a parcel that has not arrived is not owed for,
 * however long ago the customer paid.
 */
export function PayablesBoard({
  payables,
  summary,
  settlements,
}: {
  payables: Payable[];
  summary: PayableSummary[];
  settlements: Settlement[];
}) {
  const router = useRouter();

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reference, setReference] = useState('');
  const [method, setMethod] = useState('NEFT');
  const [holdReason, setHoldReason] = useState('');
  const [holdingId, setHoldingId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const eligible = useMemo(() => payables.filter((row) => row.status === 'ELIGIBLE'), [payables]);

  const selectedTotal = useMemo(
    () =>
      eligible
        .filter((row) => selected.has(row.id))
        .reduce((total, row) => total + row.payablePaise, 0),
    [eligible, selected],
  );

  async function run(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key);
    setError(null);
    setNotice(null);

    try {
      await action();
      setNotice(message);
      setSelected(new Set());
      setHoldingId(null);
      setHoldReason('');
      setReference('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-10">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summary.map((row) => (
          <div
            key={row.supplier.id}
            className="bg-caelens-surface/40 border-caelens-line rounded-2xl border p-5"
          >
            <dt className="text-caelens-muted text-xs tracking-wide">{row.supplier.name}</dt>
            <dd className="mt-2 text-2xl font-semibold text-white">
              {formatPaise(row.eligiblePaise)}
            </dd>
            <p className="text-caelens-cream/30 mt-1 text-[11px]">
              payable now · {formatPaise(row.pendingPaise)} not owed yet
              {row.onHoldPaise > 0 ? ` · ${formatPaise(row.onHoldPaise)} on hold` : ''}
            </p>
          </div>
        ))}
      </dl>

      {/* --- Settlement run ---------------------------------------------- */}
      {selected.size > 0 && (
        <div className="border-caelens-gold/35 bg-caelens-surface/40 space-y-4 rounded-2xl border p-6">
          <h2 className="text-base font-medium text-white">
            Pay {selected.size} order{selected.size === 1 ? '' : 's'} · {formatPaise(selectedTotal)}
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Bank reference"
              name="reference"
              hint="The UTR, so a dispute can be traced."
            >
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  aria-describedby={describedBy}
                  value={reference}
                  maxLength={120}
                  onChange={(event) => setReference(event.target.value)}
                />
              )}
            </Field>

            <Field label="Method" name="method">
              {({ inputId }) => (
                <Input
                  id={inputId}
                  value={method}
                  maxLength={40}
                  onChange={(event) => setMethod(event.target.value)}
                />
              )}
            </Field>
          </div>

          <div className="flex gap-3">
            <Button
              size="sm"
              disabled={busy !== null || !reference.trim()}
              onClick={() =>
                void run(
                  'settle',
                  () =>
                    adminFetch('/admin/fulfilment/settlements', {
                      method: 'POST',
                      json: { payableIds: [...selected], reference, method },
                    }),
                  'Settlement recorded.',
                )
              }
            >
              {busy === 'settle' && <Spinner />}
              Record the payment
            </Button>

            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* --- The list ---------------------------------------------------- */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-white">Payables</h2>

        {payables.length === 0 ? (
          <p className="text-caelens-muted border-caelens-line rounded-2xl border border-dashed p-10 text-center text-sm">
            Nothing yet. A payable appears when an order is dispatched.
          </p>
        ) : (
          <ul className="space-y-2">
            {payables.map((row) => (
              <li
                key={row.id}
                className={cn(
                  'bg-caelens-surface/40 rounded-2xl border p-4',
                  selected.has(row.id) ? 'border-caelens-gold/50' : 'border-caelens-line',
                )}
              >
                <div className="flex flex-wrap items-center gap-4">
                  {row.status === 'ELIGIBLE' && (
                    <input
                      type="checkbox"
                      className="accent-caelens-gold size-4"
                      aria-label={`Include ${row.order.orderNumber} in this payment`}
                      checked={selected.has(row.id)}
                      onChange={() => toggle(row.id)}
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/orders/${row.orderId}`}
                        className="font-mono text-xs text-white hover:underline"
                      >
                        {row.order.orderNumber}
                      </Link>
                      <span
                        className={cn(
                          'rounded-pill border px-2 py-0.5 text-[10px] tracking-wide uppercase',
                          TONE[row.status],
                        )}
                      >
                        {PAYABLE_LABELS[row.status]}
                      </span>
                      <span className="text-caelens-muted text-xs">{row.supplier.code}</span>
                    </p>

                    <p className="text-caelens-muted mt-1 text-xs">
                      goods {formatPaise(row.amountPaise)}
                      {row.shippingAdjustmentPaise > 0
                        ? ` + courier ${formatPaise(row.shippingAdjustmentPaise)}`
                        : ''}
                      {row.deductionPaise > 0
                        ? ` − deduction ${formatPaise(row.deductionPaise)}`
                        : ''}
                    </p>

                    {row.holdReason && (
                      <p className="mt-1 text-xs text-amber-200/80">{row.holdReason}</p>
                    )}

                    {row.settlement && (
                      <p className="text-caelens-cream/30 mt-1 text-xs">
                        Paid {formatDate(row.settlement.paidAt)} · {row.settlement.reference}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="text-sm text-white">{formatPaise(row.payablePaise)}</p>
                  </div>

                  <div className="flex gap-2">
                    {row.status === 'ELIGIBLE' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setHoldingId(holdingId === row.id ? null : row.id)}
                      >
                        Hold
                      </Button>
                    )}

                    {row.status === 'ON_HOLD' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onClick={() =>
                          void run(
                            row.id,
                            () =>
                              adminFetch(`/admin/fulfilment/payables/${row.id}/release`, {
                                method: 'POST',
                              }),
                            'Hold lifted.',
                          )
                        }
                      >
                        {busy === row.id && <Spinner />}
                        Release
                      </Button>
                    )}
                  </div>
                </div>

                {holdingId === row.id && (
                  <div className="border-caelens-line mt-4 flex items-end gap-3 border-t pt-4">
                    <Field label="Why is it being withheld?" name="reason">
                      {({ inputId }) => (
                        <Input
                          id={inputId}
                          value={holdReason}
                          maxLength={300}
                          placeholder="Item arrived damaged"
                          onChange={(event) => setHoldReason(event.target.value)}
                        />
                      )}
                    </Field>

                    <Button
                      size="sm"
                      disabled={busy !== null || !holdReason.trim()}
                      onClick={() =>
                        void run(
                          row.id,
                          () =>
                            adminFetch(`/admin/fulfilment/payables/${row.id}/hold`, {
                              method: 'POST',
                              json: { reason: holdReason },
                            }),
                          'Payable held.',
                        )
                      }
                    >
                      {busy === row.id && <Spinner />}
                      Hold it
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* --- Past runs --------------------------------------------------- */}
      {settlements.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold text-white">Payments made</h2>

          <ul className="divide-caelens-line border-caelens-line divide-y rounded-2xl border">
            {settlements.map((settlement) => (
              <li key={settlement.id} className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <p className="text-sm text-white">{settlement.reference}</p>
                  <p className="text-caelens-muted mt-0.5 text-xs">
                    {settlement.supplier.name} · {settlement._count.payables} order
                    {settlement._count.payables === 1 ? '' : 's'} · {formatDate(settlement.paidAt)}
                    {settlement.method ? ` · ${settlement.method}` : ''}
                  </p>
                </div>
                <p className="text-sm text-white">{formatPaise(settlement.amountPaise)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

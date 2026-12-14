'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatPaise } from '@caelens/shared';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import {
  RETURN_LABELS,
  type ReturnRequest,
  type ReturnStatus,
  type ReturnedCondition,
} from '@/features/fulfilment/types';
import { cn } from '@/lib/utils';

const TONE: Record<ReturnStatus, string> = {
  REQUESTED: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  APPROVED: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  IN_TRANSIT: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  RECEIVED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  RESOLVED: 'border-caelens-line bg-white/5 text-caelens-muted',
  REJECTED: 'border-caelens-line bg-white/5 text-caelens-muted',
  CANCELLED: 'border-caelens-line bg-white/5 text-caelens-muted',
};

const CONDITIONS: Array<{ value: ReturnedCondition; label: string }> = [
  { value: 'GOOD', label: 'Good — back into stock' },
  { value: 'DAMAGED', label: 'Damaged — written off' },
  { value: 'WRONG_ITEM', label: 'Wrong item' },
];

/**
 * Returns, in the order they have to be handled.
 *
 * The buttons follow the state the return is actually in, so the sequence the
 * API insists on — agree, receive, inspect, then refund — is also the sequence
 * the page offers. Nobody can refund something that has not arrived, because
 * there is no button for it until it has.
 */
export function ReturnsBoard({ returns }: { returns: ReturnRequest[] }) {
  const router = useRouter();

  const [open, setOpen] = useState<string | null>(null);
  const [refundRupees, setRefundRupees] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [conditions, setConditions] = useState<Record<string, ReturnedCondition>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key);
    setError(null);
    setNotice(null);

    try {
      await action();
      setNotice(message);
      setOpen(null);
      setRejectReason('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  if (returns.length === 0) {
    return (
      <p className="text-caelens-muted border-caelens-line rounded-2xl border border-dashed p-12 text-center text-sm">
        No returns. They appear here when a customer asks for one.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <ul className="space-y-3">
        {returns.map((request) => {
          const lineValue = request.items.reduce(
            (total, line) => total + line.orderItem.unitPricePaise * line.quantity,
            0,
          );

          return (
            <li
              key={request.id}
              className="bg-caelens-surface/40 border-caelens-line rounded-2xl border p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-white">{request.returnNumber}</span>
                    <span
                      className={cn(
                        'rounded-pill border px-2 py-0.5 text-[10px] tracking-wide uppercase',
                        TONE[request.status],
                      )}
                    >
                      {RETURN_LABELS[request.status]}
                    </span>
                    <Link
                      href={`/admin/orders/${request.order.id}`}
                      className="text-caelens-muted text-xs hover:underline"
                    >
                      {request.order.orderNumber}
                    </Link>
                  </p>

                  <p className="text-caelens-muted mt-2 text-sm">{request.reason}</p>
                  {request.customerNote && (
                    <p className="text-caelens-muted mt-1 text-xs">{request.customerNote}</p>
                  )}

                  <ul className="text-caelens-muted mt-3 space-y-1 text-xs">
                    {request.items.map((line) => (
                      <li key={line.id}>
                        {line.orderItem.productName} · {line.orderItem.size} ·{' '}
                        {line.orderItem.colorName} · ×{line.quantity}
                        {line.condition ? ` — ${line.condition.toLowerCase()}` : ''}
                        {line.restocked ? ' · restocked' : ''}
                      </li>
                    ))}
                  </ul>

                  {request.rejectionReason && (
                    <p className="text-caelens-muted mt-2 text-xs">
                      Declined: {request.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="text-right">
                  <p className="text-sm text-white">
                    {formatPaise(request.approvedRefundPaise ?? lineValue)}
                  </p>
                  <p className="text-caelens-cream/30 mt-0.5 text-xs">
                    {request.approvedRefundPaise === null ? 'line value' : 'agreed refund'}
                  </p>
                </div>
              </div>

              {/* --- What can be done next --------------------------------- */}
              <div className="border-caelens-line mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
                {request.status === 'REQUESTED' && (
                  <>
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => {
                        setOpen(open === `approve-${request.id}` ? null : `approve-${request.id}`);
                        setRefundRupees(String(lineValue / 100));
                      }}
                    >
                      Approve
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setOpen(open === `reject-${request.id}` ? null : `reject-${request.id}`)
                      }
                    >
                      Decline
                    </Button>
                  </>
                )}

                {request.status === 'APPROVED' && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        request.id,
                        () =>
                          adminFetch(`/admin/returns/${request.id}/in-transit`, {
                            method: 'POST',
                          }),
                        'Marked on its way back.',
                      )
                    }
                  >
                    {busy === request.id && <Spinner />}
                    Customer has sent it
                  </Button>
                )}

                {request.status === 'IN_TRANSIT' && (
                  <Button
                    size="sm"
                    disabled={busy !== null}
                    onClick={() =>
                      setOpen(open === `receive-${request.id}` ? null : `receive-${request.id}`)
                    }
                  >
                    It has arrived
                  </Button>
                )}

                {request.status === 'RECEIVED' && (
                  <Button
                    size="sm"
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        request.id,
                        () =>
                          adminFetch(`/admin/returns/${request.id}/resolve`, { method: 'POST' }),
                        'Closed. Good items are back in stock and the refund is away.',
                      )
                    }
                  >
                    {busy === request.id && <Spinner />}
                    Restock and refund
                  </Button>
                )}
              </div>

              {/* --- Approve ----------------------------------------------- */}
              {open === `approve-${request.id}` && (
                <div className="mt-4 flex items-end gap-3">
                  <Field
                    label="Refund (₹)"
                    name="approvedRefundPaise"
                    hint="What the customer will be given back."
                  >
                    {({ inputId, describedBy }) => (
                      <Input
                        id={inputId}
                        aria-describedby={describedBy}
                        type="number"
                        min={0}
                        step="0.01"
                        value={refundRupees}
                        onChange={(event) => setRefundRupees(event.target.value)}
                        className="w-40"
                      />
                    )}
                  </Field>

                  <Button
                    size="sm"
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        request.id,
                        () =>
                          adminFetch(`/admin/returns/${request.id}/approve`, {
                            method: 'POST',
                            json: {
                              approvedRefundPaise: Math.round(Number(refundRupees) * 100),
                            },
                          }),
                        'Approved. The customer has been told to send it back.',
                      )
                    }
                  >
                    {busy === request.id && <Spinner />}
                    Approve it
                  </Button>
                </div>
              )}

              {/* --- Decline ----------------------------------------------- */}
              {open === `reject-${request.id}` && (
                <div className="mt-4 flex items-end gap-3">
                  <Field label="Why?" name="reason" hint="The customer sees this.">
                    {({ inputId, describedBy }) => (
                      <Input
                        id={inputId}
                        aria-describedby={describedBy}
                        value={rejectReason}
                        maxLength={300}
                        onChange={(event) => setRejectReason(event.target.value)}
                      />
                    )}
                  </Field>

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null || !rejectReason.trim()}
                    onClick={() =>
                      void run(
                        request.id,
                        () =>
                          adminFetch(`/admin/returns/${request.id}/reject`, {
                            method: 'POST',
                            json: { reason: rejectReason },
                          }),
                        'Declined.',
                      )
                    }
                  >
                    {busy === request.id && <Spinner />}
                    Decline it
                  </Button>
                </div>
              )}

              {/* --- Receive and inspect ----------------------------------- */}
              {open === `receive-${request.id}` && (
                <div className="border-caelens-line mt-4 space-y-3 border-t pt-4">
                  <p className="text-caelens-muted text-xs">
                    Only items marked good go back into stock.
                  </p>

                  {request.items.map((line) => (
                    <div key={line.id} className="flex items-end gap-3">
                      <Field label={`${line.orderItem.productName} · ${line.orderItem.size}`}>
                        {({ inputId }) => (
                          <Select
                            id={inputId}
                            value={conditions[line.id] ?? 'GOOD'}
                            onChange={(event) =>
                              setConditions((previous) => ({
                                ...previous,
                                [line.id]: event.target.value as ReturnedCondition,
                              }))
                            }
                          >
                            {CONDITIONS.map((condition) => (
                              <option key={condition.value} value={condition.value}>
                                {condition.label}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                    </div>
                  ))}

                  <Button
                    size="sm"
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        request.id,
                        () =>
                          adminFetch(`/admin/returns/${request.id}/receive`, {
                            method: 'POST',
                            json: {
                              items: request.items.map((line) => ({
                                returnItemId: line.id,
                                condition: conditions[line.id] ?? 'GOOD',
                              })),
                            },
                          }),
                        'Recorded. You can close it when you are ready.',
                      )
                    }
                  >
                    {busy === request.id && <Spinner />}
                    Record what arrived
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

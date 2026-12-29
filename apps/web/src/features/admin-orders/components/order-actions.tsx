'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import { STATUS_LABELS, type OrderStatus } from '@/features/checkout/types';
import type { AdminOrderDetail } from '@/features/admin-orders/types';

/** What each move actually does, so nobody has to remember. */
const CONSEQUENCES: Partial<Record<OrderStatus, string>> = {
  DISPATCHED: 'Stock leaves the catalogue when you mark this dispatched.',
  CANCELLED: 'Cancelling releases the stock this order is holding.',
};

/**
 * The buttons that move one order along.
 *
 * Only the transitions the API will actually accept are offered — the server
 * sends them with the order — so a member of staff is never shown a button
 * that returns an error. What a move costs is written next to it: dispatch is
 * the point of no return for stock, and cancelling is the point of no return
 * for the order.
 */
export function OrderActions({ order }: { order: AdminOrderDetail }) {
  const router = useRouter();

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [codAmount, setCodAmount] = useState(String(order.totalPaise / 100));
  const [confirming, setConfirming] = useState<OrderStatus | null>(null);

  async function run(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key);
    setError(null);
    setNotice(null);

    try {
      await action();
      setNotice(message);
      setConfirming(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  const moves = order.nextStatuses.filter((status) => status !== 'CANCELLED');
  const canCancel = order.nextStatuses.includes('CANCELLED');
  const codOutstanding =
    order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID' && order.status !== 'CANCELLED';

  return (
    <div className="space-y-5">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {moves.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-caelens-muted text-xs tracking-wide">Move this order</h3>

          <div className="flex flex-wrap gap-2">
            {moves.map((status) => (
              <Button
                key={status}
                size="sm"
                variant={status === 'DISPATCHED' ? 'outline' : 'primary'}
                disabled={busy !== null}
                onClick={() =>
                  status === 'DISPATCHED'
                    ? setConfirming(status)
                    : void run(
                        status,
                        () =>
                          adminFetch(`/admin/orders/${order.id}/status`, {
                            method: 'POST',
                            json: { status },
                          }),
                        `Marked ${STATUS_LABELS[status].toLowerCase()}.`,
                      )
                }
              >
                {busy === status && <Spinner />}
                Mark {STATUS_LABELS[status].toLowerCase()}
              </Button>
            ))}
          </div>

          {confirming === 'DISPATCHED' && (
            <Alert tone="info">
              <p>{CONSEQUENCES.DISPATCHED}</p>
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(
                      'DISPATCHED',
                      () =>
                        adminFetch(`/admin/orders/${order.id}/status`, {
                          method: 'POST',
                          json: { status: 'DISPATCHED' },
                        }),
                      'Dispatched. Stock has left the catalogue.',
                    )
                  }
                >
                  {busy === 'DISPATCHED' && <Spinner />}
                  Yes, dispatch it
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                  Not yet
                </Button>
              </div>
            </Alert>
          )}
        </div>
      )}

      {codOutstanding && (
        <div className="border-caelens-line space-y-3 border-t pt-5">
          <h3 className="text-caelens-muted text-xs tracking-wide">Cash collected</h3>

          <div className="flex items-end gap-3">
            <Field label="Amount in rupees" name="amountPaise">
              {({ inputId }) => (
                <Input
                  id={inputId}
                  type="number"
                  min={1}
                  step="0.01"
                  value={codAmount}
                  onChange={(event) => setCodAmount(event.target.value)}
                  className="w-40"
                />
              )}
            </Field>

            <Button
              size="sm"
              disabled={busy !== null}
              onClick={() =>
                void run(
                  'cod',
                  () =>
                    adminFetch(`/admin/orders/${order.id}/cod-collected`, {
                      method: 'POST',
                      // Rupees in the form, paise on the wire. The API stores
                      // minor units and never sees a fractional figure.
                      json: { amountPaise: Math.round(Number(codAmount) * 100) },
                    }),
                  'Payment recorded.',
                )
              }
            >
              {busy === 'cod' && <Spinner />}
              Record payment
            </Button>
          </div>
        </div>
      )}

      {order.paymentMethod === 'PREPAID' && order.paymentStatus !== 'PAID' && (
        <Alert tone="info">
          <p>
            This is a prepaid order. Its payment status comes from the payment gateway — it cannot
            be marked paid by hand. If the customer says they paid and it still shows unpaid, ask
            Razorpay directly.
          </p>
          <div className="mt-3">
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={() =>
                void run(
                  'verify',
                  () => adminFetch(`/admin/payments/orders/${order.id}/verify`, { method: 'POST' }),
                  'Checked with Razorpay. This page now shows what it said.',
                )
              }
            >
              {busy === 'verify' && <Spinner />}
              Check with Razorpay
            </Button>
          </div>
        </Alert>
      )}

      <div className="border-caelens-line space-y-3 border-t pt-5">
        <h3 className="text-caelens-muted text-xs tracking-wide">Add a note</h3>

        <div className="flex items-end gap-3">
          <Field label="Staff note" name="message" hint="Only the dashboard sees this.">
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={note}
                maxLength={400}
                onChange={(event) => setNote(event.target.value)}
              />
            )}
          </Field>

          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null || !note.trim()}
            onClick={() =>
              void run(
                'note',
                () =>
                  adminFetch(`/admin/orders/${order.id}/notes`, {
                    method: 'POST',
                    json: { message: note, isCustomerVisible: false },
                  }),
                'Note added.',
              ).then(() => setNote(''))
            }
          >
            {busy === 'note' && <Spinner />}
            Add note
          </Button>
        </div>
      </div>

      {canCancel && (
        <div className="border-caelens-line space-y-3 border-t pt-5">
          <h3 className="text-caelens-muted text-xs tracking-wide">Cancel</h3>
          <p className="text-caelens-muted text-xs">{CONSEQUENCES.CANCELLED}</p>

          <div className="flex items-end gap-3">
            <Field label="Reason" name="reason" hint="Shown to the customer.">
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  aria-describedby={describedBy}
                  value={reason}
                  maxLength={300}
                  placeholder="Out of stock at the supplier"
                  onChange={(event) => setReason(event.target.value)}
                />
              )}
            </Field>

            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null || !reason.trim()}
              onClick={() =>
                void run(
                  'cancel',
                  () =>
                    adminFetch(`/admin/orders/${order.id}/cancel`, {
                      method: 'POST',
                      json: { reason },
                    }),
                  'Order cancelled and its stock released.',
                )
              }
            >
              {busy === 'cancel' && <Spinner />}
              Cancel order
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

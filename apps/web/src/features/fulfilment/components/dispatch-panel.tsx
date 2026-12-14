'use client';

import { useRouter } from 'next/navigation';
import { Truck } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import {
  DISPATCH_LABELS,
  SHIPMENT_LABELS,
  type Dispatch,
  type Shipment,
  type ShipmentStatus,
  type Supplier,
} from '@/features/fulfilment/types';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/format';

/** Tracking updates staff record by hand, in the order they usually happen. */
const TRACKING_STEPS: Array<{ status: ShipmentStatus; label: string; description: string }> = [
  { status: 'IN_TRANSIT', label: 'In transit', description: 'In transit.' },
  {
    status: 'OUT_FOR_DELIVERY',
    label: 'Out for delivery',
    description: 'Out for delivery.',
  },
  { status: 'DELIVERED', label: 'Delivered', description: 'Delivered to the customer.' },
  { status: 'FAILED', label: 'Delivery failed', description: 'Delivery was attempted.' },
  { status: 'RTO', label: 'Returned to sender', description: 'Returned to the sender.' },
];

/**
 * The supplier side of one order.
 *
 * Follows PRD §6.1 step by step, and says what each step costs before it is
 * taken — dispatch commits stock, delivery starts the clock on paying the
 * supplier. Only the steps the API will actually accept are offered.
 */
export function DispatchPanel({
  orderId,
  orderStatus,
  suppliers,
  dispatch,
  shipment,
  unpricedCount,
}: {
  orderId: string;
  orderStatus: string;
  suppliers: Supplier[];
  dispatch: Dispatch | null;
  shipment: Shipment | null;
  unpricedCount: number;
}) {
  const router = useRouter();

  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [courierName, setCourierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [shippingRupees, setShippingRupees] = useState('');
  const [supplierPaysShipping, setSupplierPaysShipping] = useState(true);
  const [rejectReason, setRejectReason] = useState('');
  const [updatePlace, setUpdatePlace] = useState('');
  const [updateNote, setUpdateNote] = useState('');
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
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  const dispatchable = orderStatus === 'CONFIRMED' || orderStatus === 'PROCESSING';

  return (
    <section className="bg-caelens-surface/40 border-caelens-line space-y-5 rounded-2xl border p-5">
      <h2 className="text-caelens-gold flex items-center gap-2 text-xs tracking-[0.2em] uppercase">
        <Truck className="size-3.5" aria-hidden />
        Supplier
      </h2>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {/* --- No dispatch yet ------------------------------------------- */}
      {!dispatch && (
        <>
          {!dispatchable ? (
            <p className="text-caelens-muted text-sm">
              {orderStatus === 'PENDING'
                ? 'This order is still waiting for payment.'
                : `An order that is ${orderStatus.toLowerCase()} cannot be dispatched.`}
            </p>
          ) : suppliers.length === 0 ? (
            <Alert tone="info">Add a supplier first — there is nobody to ask.</Alert>
          ) : (
            <div className="space-y-4">
              {unpricedCount > 0 && (
                <Alert tone="info">
                  {unpricedCount} item{unpricedCount === 1 ? ' has' : 's have'} no cost price for
                  this supplier. You can still dispatch, but the payable will be held until the
                  price is recorded.
                </Alert>
              )}

              <Field label="Supplier" name="supplierId">
                {({ inputId }) => (
                  <Select
                    id={inputId}
                    value={supplierId}
                    onChange={(event) => setSupplierId(event.target.value)}
                  >
                    {suppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name} ({supplier.code})
                      </option>
                    ))}
                  </Select>
                )}
              </Field>

              <Field label="Note for the supplier (optional)" name="note">
                {({ inputId }) => (
                  <Textarea
                    id={inputId}
                    value={note}
                    maxLength={2000}
                    onChange={(event) => setNote(event.target.value)}
                  />
                )}
              </Field>

              <Button
                size="sm"
                disabled={busy !== null || !supplierId}
                onClick={() =>
                  void run(
                    'create',
                    () =>
                      adminFetch(`/admin/fulfilment/orders/${orderId}/dispatch`, {
                        method: 'POST',
                        json: { supplierId, note: note || undefined },
                      }),
                    'Dispatch requested.',
                  )
                }
              >
                {busy === 'create' && <Spinner />}
                Request dispatch
              </Button>
            </div>
          )}
        </>
      )}

      {/* --- Dispatch in flight ----------------------------------------- */}
      {dispatch && (
        <div className="space-y-4">
          <dl className="text-caelens-muted space-y-1 text-xs">
            <div className="flex justify-between">
              <dt>Status</dt>
              <dd className="text-white">{DISPATCH_LABELS[dispatch.status]}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Goods cost</dt>
              <dd className={cn(dispatch.costPaise === 0 && 'text-amber-200')}>
                {formatPaise(dispatch.costPaise)}
              </dd>
            </div>
          </dl>

          {dispatch.supplierNote && (
            <p className="text-caelens-muted text-xs">Supplier said: {dispatch.supplierNote}</p>
          )}

          {dispatch.rejectionReason && (
            <Alert tone="error">The supplier declined: {dispatch.rejectionReason}</Alert>
          )}

          {dispatch.status === 'REQUESTED' && (
            <div className="space-y-3">
              <Button
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'confirm',
                    () =>
                      adminFetch(`/admin/fulfilment/dispatches/${dispatch.id}/confirm`, {
                        method: 'POST',
                        json: {},
                      }),
                    'Supplier confirmed.',
                  )
                }
              >
                {busy === 'confirm' && <Spinner />}
                Supplier confirmed it
              </Button>

              <div className="flex items-end gap-2">
                <Field label="Or they declined — why?" name="reason">
                  {({ inputId }) => (
                    <Input
                      id={inputId}
                      value={rejectReason}
                      maxLength={300}
                      placeholder="Out of stock"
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
                      'reject',
                      () =>
                        adminFetch(`/admin/fulfilment/dispatches/${dispatch.id}/reject`, {
                          method: 'POST',
                          json: { reason: rejectReason },
                        }),
                      'Recorded. The stock hold has been released.',
                    )
                  }
                >
                  {busy === 'reject' && <Spinner />}
                  Declined
                </Button>
              </div>
            </div>
          )}

          {dispatch.status === 'CONFIRMED' && (
            <Button
              size="sm"
              disabled={busy !== null}
              onClick={() =>
                void run(
                  'packed',
                  () =>
                    adminFetch(`/admin/fulfilment/dispatches/${dispatch.id}/packed`, {
                      method: 'POST',
                      json: {},
                    }),
                  'Marked packed.',
                )
              }
            >
              {busy === 'packed' && <Spinner />}
              Mark packed
            </Button>
          )}

          {dispatch.status === 'PACKED' && (
            <div className="border-caelens-line space-y-4 border-t pt-4">
              <p className="text-caelens-muted text-xs">
                Handing it to the courier commits the stock and opens a payable.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Courier" name="courierName">
                  {({ inputId }) => (
                    <Input
                      id={inputId}
                      value={courierName}
                      placeholder="Delhivery"
                      onChange={(event) => setCourierName(event.target.value)}
                    />
                  )}
                </Field>

                <Field label="Tracking number" name="trackingNumber">
                  {({ inputId }) => (
                    <Input
                      id={inputId}
                      value={trackingNumber}
                      onChange={(event) => setTrackingNumber(event.target.value)}
                    />
                  )}
                </Field>

                <Field
                  label="Courier charge (₹)"
                  name="shippingCostPaise"
                  hint="What the courier actually charged."
                >
                  {({ inputId, describedBy }) => (
                    <Input
                      id={inputId}
                      aria-describedby={describedBy}
                      type="number"
                      min={0}
                      value={shippingRupees}
                      onChange={(event) => setShippingRupees(event.target.value)}
                    />
                  )}
                </Field>
              </div>

              <label className="text-caelens-muted flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="accent-caelens-gold mt-0.5 size-4"
                  checked={supplierPaysShipping}
                  onChange={(event) => setSupplierPaysShipping(event.target.checked)}
                />
                <span>
                  The supplier bears the courier charge
                  <span className="text-caelens-muted block text-xs">
                    Unticking it adds the charge to what CAELENS owes them.
                  </span>
                </span>
              </label>

              <Button
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'ship',
                    () =>
                      adminFetch(`/admin/fulfilment/dispatches/${dispatch.id}/ship`, {
                        method: 'POST',
                        json: {
                          courierName: courierName || undefined,
                          trackingNumber: trackingNumber || undefined,
                          shippingCostPaise: shippingRupees
                            ? Math.round(Number(shippingRupees) * 100)
                            : 0,
                          supplierPaysShipping,
                        },
                      }),
                    'Dispatched. Stock has left the catalogue.',
                  )
                }
              >
                {busy === 'ship' && <Spinner />}
                Handed to the courier
              </Button>
            </div>
          )}
        </div>
      )}

      {/* --- Tracking ---------------------------------------------------- */}
      {shipment && (
        <div className="border-caelens-line space-y-4 border-t pt-4">
          <h3 className="text-caelens-muted text-xs tracking-wide">
            {SHIPMENT_LABELS[shipment.status]}
            {shipment.trackingNumber ? ` · ${shipment.trackingNumber}` : ''}
          </h3>

          <dl className="text-caelens-muted space-y-1 text-xs">
            <div className="flex justify-between">
              <dt>Courier charged</dt>
              <dd>{formatPaise(shipment.shippingCostPaise)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Recovered from customer</dt>
              <dd>{formatPaise(shipment.shippingRecoveredPaise)}</dd>
            </div>
          </dl>

          {shipment.status !== 'DELIVERED' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Where is it? (optional)" name="location" hint="The customer sees this.">
                {({ inputId, describedBy }) => (
                  <Input
                    id={inputId}
                    aria-describedby={describedBy}
                    value={updatePlace}
                    maxLength={160}
                    placeholder="Bengaluru hub"
                    onChange={(event) => setUpdatePlace(event.target.value)}
                  />
                )}
              </Field>
              <Field
                label="Note (optional)"
                name="description"
                hint="Used in place of the usual wording."
              >
                {({ inputId, describedBy }) => (
                  <Input
                    id={inputId}
                    aria-describedby={describedBy}
                    value={updateNote}
                    maxLength={400}
                    onChange={(event) => setUpdateNote(event.target.value)}
                  />
                )}
              </Field>
            </div>
          )}

          {shipment.status !== 'DELIVERED' && (
            <div className="flex flex-wrap gap-2">
              {TRACKING_STEPS.filter((step) => step.status !== shipment.status).map((step) => (
                <Button
                  key={step.status}
                  size="sm"
                  variant={step.status === 'DELIVERED' ? 'primary' : 'outline'}
                  disabled={busy !== null}
                  onClick={() =>
                    void run(
                      step.status,
                      async () => {
                        await adminFetch(`/admin/fulfilment/shipments/${shipment.id}/events`, {
                          method: 'POST',
                          json: {
                            status: step.status,
                            description: updateNote.trim() || step.description,
                            location: updatePlace.trim() || undefined,
                          },
                        });
                        // Cleared so it is not attached to the next update too.
                        setUpdatePlace('');
                        setUpdateNote('');
                      },
                      step.status === 'DELIVERED'
                        ? 'Delivered. The supplier payable is now eligible.'
                        : 'Tracking updated.',
                    )
                  }
                >
                  {busy === step.status && <Spinner />}
                  {step.label}
                </Button>
              ))}
            </div>
          )}

          {shipment.events && shipment.events.length > 0 && (
            <ol className="space-y-2">
              {shipment.events.map((event) => (
                <li key={event.id} className="text-caelens-muted flex gap-2 text-xs">
                  <span className="bg-caelens-gold/40 mt-1.5 size-1 shrink-0 rounded-full" />
                  <div>
                    {event.description}
                    <span className="text-caelens-cream/30 block">
                      {formatDateTime(event.occurredAt)}
                      {event.location ? ` · ${event.location}` : ''}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

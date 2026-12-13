'use client';

import { useRouter } from 'next/navigation';
import { RETURN_WINDOW_DAYS } from '@caelens/shared';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { CheckoutError, requestReturn } from '@/features/checkout/client';
import type { OrderItem } from '@/features/checkout/types';

const REASONS = [
  'It does not fit',
  'Not what I expected',
  'It arrived damaged or faulty',
  'I was sent the wrong item',
  'I changed my mind',
];

/**
 * Asking to send something back.
 *
 * Only offered on a delivered order of a signed-in customer — the API checks
 * both again, and the return window, so this is a convenience rather than the
 * rule. Nothing is refunded by asking: the request goes to a person, who
 * agrees it, and the refund follows once the items are back and checked.
 */
export function RequestReturn({ orderNumber, items }: { orderNumber: string; items: OrderItem[] }) {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState(REASONS[0]!);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const chosen = items
    .map((item) => ({ item, quantity: quantities[item.id] ?? 0 }))
    .filter((line) => line.quantity > 0);

  async function submit() {
    setError(null);
    setBusy(true);

    try {
      await requestReturn(orderNumber, {
        items: chosen.map((line) => ({ orderItemId: line.item.id, quantity: line.quantity })),
        reason,
        customerNote: note.trim() || undefined,
      });

      setDone(true);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof CheckoutError ? err.message : 'Could not send that request.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Alert tone="success">
        Return requested. We will email you once it has been reviewed, with how to send the items
        back.
      </Alert>
    );
  }

  if (!open) {
    return (
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
        Request a return
      </Button>
    );
  }

  return (
    <div className="border-caelens-line space-y-4 rounded-xl border p-4">
      <p className="text-caelens-muted text-xs">
        Returns can be requested within {RETURN_WINDOW_DAYS} days of delivery. Choose what you are
        sending back.
      </p>

      {error && <Alert tone="error">{error}</Alert>}

      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-white">
              {item.productName}
              <span className="text-caelens-muted block text-xs">
                {item.size} · {item.colorName}
              </span>
            </span>

            <select
              aria-label={`How many ${item.productName} to return`}
              value={quantities[item.id] ?? 0}
              onChange={(event) =>
                setQuantities((previous) => ({
                  ...previous,
                  [item.id]: Number(event.target.value),
                }))
              }
              className="[&>option]:bg-caelens-bg border-caelens-line rounded-lg border bg-white/[0.04] px-2 py-1.5 text-sm text-white"
            >
              {Array.from({ length: item.quantity + 1 }, (_unused, count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>

      <label className="block space-y-2">
        <span className="text-caelens-muted block text-xs">Why?</span>
        <select
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="[&>option]:bg-caelens-bg border-caelens-line w-full rounded-xl border bg-white/[0.04] px-3 py-2.5 text-sm text-white"
        >
          {REASONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>

      <Field label="Anything we should know? (optional)">
        {({ inputId }) => (
          <Textarea
            id={inputId}
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>

      <div className="flex gap-2">
        <Button size="sm" disabled={busy || chosen.length === 0} onClick={() => void submit()}>
          {busy && <Spinner />}
          Send request
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

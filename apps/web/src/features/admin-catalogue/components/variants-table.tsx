'use client';

import { useRouter } from 'next/navigation';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatPaise } from '@caelens/shared';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch, rupeesToPaise } from '@/features/admin-catalogue/client';
import { INVENTORY_REASONS, type AdminVariant } from '@/features/admin-catalogue/types';
import type { ColorSummary } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

interface Props {
  productId: string;
  productName: string;
  variants: AdminVariant[];
  colors: ColorSummary[];
}

/**
 * Sizes, colours and stock for one product.
 *
 * Stock is changed by a signed amount with a reason, never by typing a new
 * total. "Received 12" is a fact that can be audited; "the number is now 47"
 * discards how it got there, and silently overwrites whatever another admin
 * did in the meantime.
 */
export function VariantsTable({ productId, productName, variants, colors }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  async function run(action: () => Promise<void>, message: string) {
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(message);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Sizes and stock</h2>
          {variants.length === 0 && (
            <p className="text-caelens-muted mt-1 text-sm">
              A product needs at least one size before it can be published.
            </p>
          )}
        </div>
        <Button size="sm" variant="outline" onClick={() => setAdding((open) => !open)}>
          <Plus className="size-4" />
          Add size
        </Button>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {adding && (
        <form
          className="bg-caelens-surface/50 border-caelens-line grid gap-4 rounded-2xl border p-5 sm:grid-cols-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const price = String(data.get('price') ?? '').trim();

            setBusy('new');
            await run(
              () =>
                adminFetch(`/admin/catalogue/products/${productId}/variants`, {
                  method: 'POST',
                  json: {
                    sku: String(data.get('sku') ?? '')
                      .trim()
                      .toUpperCase(),
                    size: String(data.get('size') ?? '').trim(),
                    colorId: String(data.get('colorId') ?? ''),
                    price: price ? rupeesToPaise(price) : null,
                  },
                }),
              'Size added.',
            );
            setBusy(null);
            form.reset();
          }}
        >
          <Field label="SKU" name="sku">
            {({ inputId }) => (
              <Input id={inputId} name="sku" required placeholder="CAE-SHO-SAN-M" />
            )}
          </Field>

          <Field label="Size" name="size">
            {({ inputId }) => <Input id={inputId} name="size" required placeholder="M" />}
          </Field>

          <Field label="Colour" name="colorId">
            {({ inputId }) => (
              <select
                id={inputId}
                name="colorId"
                required
                defaultValue=""
                className="text-caelens-cream border-caelens-line w-full rounded-xl border bg-white/[0.04] px-4 py-3 text-sm focus:outline-none"
              >
                <option value="" disabled>
                  Choose
                </option>
                {colors.map((color) => (
                  <option key={color.id} value={color.id} className="bg-caelens-surface">
                    {color.name}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <div className="flex items-end">
            <Button type="submit" disabled={busy === 'new'} className="w-full">
              {busy === 'new' ? <Spinner className="size-3.5" label="Adding" /> : 'Add'}
            </Button>
          </div>
        </form>
      )}

      {variants.length === 0 ? (
        <p className="text-caelens-muted text-sm">No sizes yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-3xl border-collapse text-left text-sm">
            <thead>
              <tr className="text-caelens-muted border-caelens-line border-b text-xs tracking-wider uppercase">
                <th scope="col" className="py-3 pr-4 font-medium">
                  SKU
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Size
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Colour
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Price
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Stock
                </th>
                <th scope="col" className="py-3 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {variants.map((variant) => {
                const stock = variant.stockQuantity;

                return (
                  <tr
                    key={variant.id}
                    className={cn(
                      'border-caelens-line border-b align-top',
                      !variant.isActive && 'opacity-50',
                    )}
                  >
                    <td className="text-caelens-cream/80 py-3 pr-4 font-mono text-xs">
                      {variant.sku}
                    </td>
                    <td className="py-3 pr-4 text-white">{variant.size}</td>
                    <td className="text-caelens-muted py-3 pr-4">
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden
                          className="size-3 rounded-full ring-1 ring-white/20"
                          style={{ backgroundColor: variant.color.hexCode }}
                        />
                        {variant.color.name}
                      </span>
                    </td>
                    <td className="text-caelens-muted py-3 pr-4">{formatPaise(variant.price)}</td>
                    <td className={cn('py-3 pr-4', stock === 0 ? 'text-red-300' : 'text-white')}>
                      {stock}
                      {variant.waiting > 0 && (
                        <span className="text-caelens-muted block text-xs">
                          {variant.waiting} waiting
                        </span>
                      )}
                    </td>
                    <td className="py-3">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setAdjusting((open) => (open === variant.id ? null : variant.id))
                          }
                        >
                          Adjust
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${variant.sku}`}
                          disabled={busy === variant.id}
                          onClick={async () => {
                            if (!window.confirm(`Remove ${variant.sku} from ${productName}?`))
                              return;

                            setBusy(variant.id);
                            await run(async () => {
                              const result = await adminFetch<{ deactivated: boolean }>(
                                `/admin/catalogue/variants/${variant.id}`,
                                { method: 'DELETE' },
                              );
                              setNotice(
                                result.deactivated
                                  ? `${variant.sku} has stock history, so it was deactivated rather than deleted.`
                                  : `${variant.sku} deleted.`,
                              );
                            }, `${variant.sku} removed.`);
                            setBusy(null);
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>

                      {adjusting === variant.id && (
                        <form
                          className="mt-3 flex flex-wrap items-end justify-end gap-2"
                          onSubmit={async (event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const data = new FormData(form);
                            const amount = Number(data.get('amount') ?? 0);
                            const direction = String(data.get('direction') ?? 'add');
                            const delta = direction === 'remove' ? -amount : amount;

                            setBusy(variant.id);
                            await run(
                              () =>
                                adminFetch(`/admin/catalogue/variants/${variant.id}/stock`, {
                                  method: 'POST',
                                  json: {
                                    delta,
                                    reason: String(data.get('reason') ?? 'ADJUSTMENT'),
                                    note: String(data.get('note') ?? '').trim() || undefined,
                                  },
                                }),
                              `${variant.sku}: ${delta > 0 ? '+' : ''}${delta}.`,
                            );
                            setBusy(null);
                            setAdjusting(null);
                          }}
                        >
                          <select
                            name="direction"
                            aria-label="Add or remove"
                            className="text-caelens-cream border-caelens-line rounded-lg border bg-white/[0.04] px-3 py-2 text-xs"
                          >
                            <option value="add" className="bg-caelens-surface">
                              Add
                            </option>
                            <option value="remove" className="bg-caelens-surface">
                              Remove
                            </option>
                          </select>

                          <input
                            name="amount"
                            type="number"
                            min={1}
                            defaultValue={1}
                            required
                            aria-label="Amount"
                            className="text-caelens-cream border-caelens-line w-20 rounded-lg border bg-white/[0.04] px-3 py-2 text-xs"
                          />

                          <select
                            name="reason"
                            aria-label="Reason"
                            className="text-caelens-cream border-caelens-line rounded-lg border bg-white/[0.04] px-3 py-2 text-xs"
                          >
                            {INVENTORY_REASONS.map((reason) => (
                              <option
                                key={reason.value}
                                value={reason.value}
                                className="bg-caelens-surface"
                              >
                                {reason.label}
                              </option>
                            ))}
                          </select>

                          <input
                            name="note"
                            maxLength={400}
                            placeholder="Note (optional)"
                            aria-label="Note"
                            className="text-caelens-cream placeholder:text-caelens-cream/30 border-caelens-line w-44 rounded-lg border bg-white/[0.04] px-3 py-2 text-xs"
                          />

                          <Button type="submit" size="sm" disabled={busy === variant.id}>
                            {busy === variant.id ? (
                              <Spinner className="size-3" label="Saving" />
                            ) : (
                              <Minus className="hidden size-3" />
                            )}
                            Apply
                          </Button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { formatPaise } from '@caelens/shared';

import { Button, ButtonLink } from '@/components/ui/button';
import { countItems, subtotal, useCart, MAX_PER_LINE } from '@/features/cart/store';

/**
 * The full bag.
 *
 * The same lines as the drawer, with room to breathe — this is the page
 * people land on from a saved link or a bookmark, so it has to stand on its
 * own rather than assume the drawer was just open.
 */
export function CartPageContents() {
  const { lines, hydrated, setQuantity, remove, clear } = useCart();

  // The bag lives in this browser, so the server cannot know it. Until it has
  // been read back, say nothing rather than claim it is empty.
  if (!hydrated) {
    return <div className="h-64 animate-pulse rounded-2xl border border-white/8 bg-white/[0.02]" />;
  }

  if (lines.length === 0) {
    return (
      <div className="space-y-6">
        <p className="text-caelens-cream/55 text-sm">Your bag is empty.</p>
        <ButtonLink href="/shop">Start shopping</ButtonLink>
      </div>
    );
  }

  const count = countItems(lines);
  const total = subtotal(lines);

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_340px] lg:gap-16">
      <div>
        <ul className="divide-y divide-white/8">
          {lines.map((line) => (
            <li key={line.variantId} className="flex gap-5 py-6">
              <div className="relative size-28 shrink-0 overflow-hidden rounded-xl bg-white/5">
                {line.imageUrl ? (
                  <Image
                    src={line.imageUrl}
                    alt={line.productName}
                    fill
                    sizes="112px"
                    className="object-cover"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="absolute inset-0 m-auto size-10 rounded-full"
                    style={{ backgroundColor: line.colorHex }}
                  />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/products/${line.productSlug}`}
                      className="font-medium text-white hover:underline"
                    >
                      {line.productName}
                    </Link>
                    <p className="text-caelens-cream/45 mt-1 text-sm">
                      {line.colorName} · Size {line.size}
                    </p>
                    <p className="text-caelens-cream/30 mt-0.5 font-mono text-xs">{line.sku}</p>
                  </div>

                  <p className="text-white">{formatPaise(line.unitPrice * line.quantity)}</p>
                </div>

                <div className="mt-4 flex items-center gap-4">
                  <div className="flex items-center rounded-lg border border-white/12">
                    <button
                      type="button"
                      onClick={() => setQuantity(line.variantId, line.quantity - 1)}
                      aria-label={`Reduce the quantity of ${line.productName}`}
                      className="text-caelens-cream/70 px-3 py-2 transition-colors hover:text-white"
                    >
                      <Minus className="size-3.5" />
                    </button>
                    <span className="min-w-8 text-center text-sm text-white" aria-live="polite">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={line.quantity >= MAX_PER_LINE}
                      onClick={() => setQuantity(line.variantId, line.quantity + 1)}
                      aria-label={`Increase the quantity of ${line.productName}`}
                      className="text-caelens-cream/70 px-3 py-2 transition-colors hover:text-white disabled:opacity-30"
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => remove(line.variantId)}
                    className="text-caelens-cream/45 inline-flex items-center gap-1.5 text-sm transition-colors hover:text-red-300"
                  >
                    <Trash2 className="size-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={clear}>
            Empty the bag
          </Button>
          <Link
            href="/shop"
            className="text-caelens-cream/60 text-sm transition-colors hover:text-white"
          >
            Continue shopping
          </Link>
        </div>
      </div>

      <aside className="h-fit space-y-5 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Summary</h2>

        <dl className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-caelens-cream/60">
              {count} {count === 1 ? 'item' : 'items'}
            </dt>
            <dd className="text-white">{formatPaise(total)}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-caelens-cream/60">Delivery</dt>
            <dd className="text-caelens-cream/45">Calculated at checkout</dd>
          </div>
        </dl>

        <div className="flex items-center justify-between border-t border-white/8 pt-4">
          <span className="text-caelens-cream/70 text-sm">Subtotal</span>
          <span className="text-xl font-semibold text-white">{formatPaise(total)}</span>
        </div>

        <ButtonLink href="/checkout" className="w-full justify-center">
          Checkout
        </ButtonLink>

        <p className="text-caelens-cream/40 text-xs">
          Delivery is quoted once you give a PIN code. Prices are confirmed against our catalogue
          when you place the order.
        </p>
      </aside>
    </div>
  );
}

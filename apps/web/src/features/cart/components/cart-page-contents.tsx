'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useEffect, useRef, useState } from 'react';

import { Button, ButtonLink } from '@/components/ui/button';
import { countItems, subtotal, useCart, MAX_PER_LINE, type CartLine } from '@/features/cart/store';
import { quoteCheckout } from '@/features/checkout/client';
import type { CouponQuote } from '@/features/checkout/types';
import { CouponField } from './coupon-field';

/**
 * What the server makes of the bag's coupon, asked again whenever the bag or
 * the code changes. The bag page knows no address, so this is the only
 * thing it asks the server for.
 */
function useCouponQuote(lines: CartLine[], code: string | null, hydrated: boolean) {
  const [result, setResult] = useState<CouponQuote | null>(null);
  const [checking, setChecking] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    if (!hydrated) return;
    const id = ++requestId.current;
    let cancelled = false;

    // Left to a microtask so the effect body itself sets no state.
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      if (!code || lines.length === 0) {
        setResult(null);
        setChecking(false);
        return;
      }

      setChecking(true);
      try {
        const quote = await quoteCheckout({
          items: lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
          couponCode: code,
        });
        if (id === requestId.current) setResult(quote.coupon);
      } catch {
        // Without an answer the code is shown as typed, discounting nothing;
        // checkout asks again.
        if (id === requestId.current) setResult(null);
      } finally {
        if (id === requestId.current) setChecking(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [lines, code, hydrated]);

  // A stale answer about a code that has since been removed is not shown.
  return { result: code ? result : null, checking };
}

/**
 * The full bag.
 *
 * The same lines as the drawer, with room to breathe — this is the page
 * people land on from a saved link or a bookmark, so it has to stand on its
 * own rather than assume the drawer was just open.
 */
export function CartPageContents() {
  const { lines, hydrated, setQuantity, remove, clear, couponCode, setCoupon } = useCart();
  const coupon = useCouponQuote(lines, couponCode, hydrated);

  // The bag lives in this browser, so the server cannot know it. Until it has
  // been read back, say nothing rather than claim it is empty.
  if (!hydrated) {
    return (
      <div className="border-caelens-line h-64 animate-pulse rounded-2xl border bg-white/[0.02]" />
    );
  }

  if (lines.length === 0) {
    return (
      <div className="space-y-6">
        <p className="text-caelens-muted text-sm">Your bag is empty.</p>
        <ButtonLink href="/shop">Start shopping</ButtonLink>
      </div>
    );
  }

  const count = countItems(lines);
  const total = subtotal(lines);
  const discount = coupon.result?.applied ? coupon.result.discountPaise : 0;

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_340px] lg:gap-16">
      <div>
        <ul className="divide-caelens-line divide-y">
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
                    <p className="text-caelens-muted mt-1 text-sm">
                      {line.colorName} · Size {line.size}
                    </p>
                    <p className="text-caelens-cream/30 mt-0.5 font-mono text-xs">{line.sku}</p>
                  </div>

                  <p className="text-white">{formatPaise(line.unitPrice * line.quantity)}</p>
                </div>

                <div className="mt-4 flex items-center gap-4">
                  <div className="border-caelens-line flex items-center rounded-lg border">
                    <button
                      type="button"
                      onClick={() => setQuantity(line.variantId, line.quantity - 1)}
                      aria-label={`Reduce the quantity of ${line.productName}`}
                      className="text-caelens-muted px-3 py-2 transition-colors hover:text-white"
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
                      className="text-caelens-muted px-3 py-2 transition-colors hover:text-white disabled:opacity-30"
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => remove(line.variantId)}
                    className="text-caelens-muted inline-flex items-center gap-1.5 text-sm transition-colors hover:text-red-300"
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
            className="text-caelens-muted text-sm transition-colors hover:text-white"
          >
            Continue shopping
          </Link>
        </div>
      </div>

      <aside className="border-caelens-line bg-caelens-surface h-fit space-y-5 rounded-2xl border p-6">
        <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Summary</h2>

        <dl className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <dt className="text-caelens-muted">
              {count} {count === 1 ? 'item' : 'items'}
            </dt>
            <dd className="text-white">{formatPaise(total)}</dd>
          </div>
          {discount > 0 && (
            <div className="flex items-center justify-between">
              <dt className="text-caelens-muted">Coupon {coupon.result?.code}</dt>
              <dd className="text-caelens-gold">−{formatPaise(discount)}</dd>
            </div>
          )}
          <div className="flex items-center justify-between">
            <dt className="text-caelens-muted">Delivery</dt>
            <dd className="text-caelens-muted">Calculated at checkout</dd>
          </div>
        </dl>

        <CouponField
          code={couponCode}
          result={coupon.result}
          checking={coupon.checking}
          onApply={setCoupon}
          onRemove={() => setCoupon(null)}
        />

        <div className="border-caelens-line flex items-center justify-between border-t pt-4">
          <span className="text-caelens-muted text-sm">
            {discount > 0 ? 'Before delivery' : 'Subtotal'}
          </span>
          <span className="text-xl font-semibold text-white">
            {formatPaise(Math.max(0, total - discount))}
          </span>
        </div>

        <ButtonLink href="/checkout" className="w-full justify-center">
          Checkout
        </ButtonLink>

        <p className="text-caelens-muted text-xs">
          Delivery is quoted once you give a PIN code. Prices are confirmed against our catalogue
          when you place the order.
        </p>
      </aside>
    </div>
  );
}

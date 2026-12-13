'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { useEffect } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { formatPaise } from '@caelens/shared';

import { ButtonLink } from '@/components/ui/button';
import { countItems, subtotal, useCart, MAX_PER_LINE } from '@/features/cart/store';

/**
 * The bag, as a panel over the page.
 *
 * Opens itself when something is added, because the alternative — a silent
 * badge increment — leaves people unsure whether the click worked.
 */
export function CartDrawer() {
  const { lines, isOpen, close, setQuantity, remove } = useCart();

  // Escape closes it, and the page behind does not scroll while it is open.
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, close]);

  const count = countItems(lines);
  const total = subtotal(lines);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60]">
          <m.button
            type="button"
            aria-label="Close the bag"
            onClick={close}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/40"
          />

          <m.aside
            role="dialog"
            aria-modal="true"
            aria-label="Your bag"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            className="bg-caelens-bg absolute inset-y-0 right-0 flex w-full max-w-md flex-col"
          >
            <header className="border-caelens-line flex items-center justify-between border-b px-6 py-5">
              <h2 className="eyebrow flex items-center gap-2.5">
                Your bag
                {count > 0 && (
                  <span className="text-caelens-muted">
                    ({count} {count === 1 ? 'item' : 'items'})
                  </span>
                )}
              </h2>

              <button
                type="button"
                autoFocus
                onClick={close}
                aria-label="Close the bag"
                className="text-caelens-muted transition-colors hover:text-white"
              >
                <X className="size-5" />
              </button>
            </header>

            {lines.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
                <p className="text-caelens-muted text-sm">Your bag is empty.</p>
                <ButtonLink href="/shop" variant="outline" onClick={close}>
                  Start shopping
                </ButtonLink>
              </div>
            ) : (
              <>
                <ul className="divide-caelens-line flex-1 divide-y overflow-y-auto px-6">
                  {lines.map((line) => (
                    <li key={line.variantId} className="flex gap-4 py-5">
                      <div className="bg-caelens-surface relative h-28 w-21 shrink-0 overflow-hidden">
                        {line.imageUrl ? (
                          <Image
                            src={line.imageUrl}
                            alt={line.productName}
                            fill
                            sizes="80px"
                            className="object-cover"
                          />
                        ) : (
                          <span
                            aria-hidden
                            className="absolute inset-0 m-auto size-8 rounded-full"
                            style={{ backgroundColor: line.colorHex }}
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/products/${line.productSlug}`}
                          onClick={close}
                          className="text-sm font-medium text-white hover:underline"
                        >
                          {line.productName}
                        </Link>
                        <p className="text-caelens-muted mt-0.5 text-xs">
                          {line.colorName} · Size {line.size}
                        </p>

                        <div className="mt-3 flex items-center justify-between gap-3">
                          <div className="border-caelens-line flex items-center rounded-lg border">
                            <button
                              type="button"
                              onClick={() => setQuantity(line.variantId, line.quantity - 1)}
                              aria-label={`Reduce the quantity of ${line.productName}`}
                              className="text-caelens-muted px-2.5 py-1.5 transition-colors hover:text-white"
                            >
                              <Minus className="size-3.5" />
                            </button>
                            <span
                              className="min-w-8 text-center text-sm text-white"
                              aria-live="polite"
                            >
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={line.quantity >= MAX_PER_LINE}
                              onClick={() => setQuantity(line.variantId, line.quantity + 1)}
                              aria-label={`Increase the quantity of ${line.productName}`}
                              className="text-caelens-muted px-2.5 py-1.5 transition-colors hover:text-white disabled:opacity-30"
                            >
                              <Plus className="size-3.5" />
                            </button>
                          </div>

                          <span className="text-sm text-white">
                            {formatPaise(line.unitPrice * line.quantity)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => remove(line.variantId)}
                        aria-label={`Remove ${line.productName} from the bag`}
                        className="text-caelens-muted self-start transition-colors hover:text-red-300"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>

                <footer className="border-caelens-line space-y-4 border-t px-6 py-5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-caelens-muted">Subtotal</span>
                    <span className="text-base text-white">{formatPaise(total)}</span>
                  </div>
                  <p className="text-caelens-muted text-xs">
                    Delivery and any discounts are calculated at checkout.
                  </p>

                  <ButtonLink href="/checkout" onClick={close} className="w-full">
                    Checkout
                  </ButtonLink>

                  <ButtonLink href="/cart" variant="outline" onClick={close} className="w-full">
                    View the full bag
                  </ButtonLink>
                </footer>
              </>
            )}
          </m.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

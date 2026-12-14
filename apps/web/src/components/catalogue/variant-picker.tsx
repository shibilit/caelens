'use client';

import { Check, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatPaise } from '@caelens/shared';

import { DeliveryCheck } from '@/components/catalogue/delivery-check';
import { NotifyMe } from '@/components/catalogue/notify-me';
import { SizeGuide } from '@/components/catalogue/size-guide';
import { shapeForCategory } from '@/components/home/garment-silhouette';
import { AddToBag } from '@/features/cart/components/add-to-bag';
import { useColorChoice } from '@/features/catalogue/color-choice';
import { MAX_PER_LINE } from '@/features/cart/store';
import { sizeChartFor } from '@/features/catalogue/size-guide';
import type { ProductDetail } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

/**
 * Colour and size selection.
 *
 * Sizes are offered per colour, because a product rarely stocks every size in
 * every colourway. Picking a colour that does not come in the chosen size
 * clears the size rather than leaving a selection that cannot be bought.
 */
export function VariantPicker({
  product,
  promises,
}: {
  product: ProductDetail;
  /** Short lines about delivery and payment, true as the shop is set up now. */
  promises: string[];
}) {
  const colors = useMemo(() => {
    const seen = new Map<string, ProductDetail['variants'][number]['color']>();
    for (const variant of product.variants) seen.set(variant.color.slug, variant.color);
    return [...seen.values()];
  }, [product.variants]);

  // Shared with the photographs, which change with it.
  const { slug: colorSlug, choose: setColorSlug } = useColorChoice();
  const [size, setSize] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);

  const sizeChart = useMemo(
    () =>
      sizeChartFor(shapeForCategory(product.category.slug), [
        ...new Set(product.variants.map((variant) => variant.size)),
      ]),
    [product.category.slug, product.variants],
  );

  const sizesForColor = useMemo(
    () =>
      product.variants
        .filter((variant) => variant.color.slug === colorSlug)
        .map((variant) => ({
          size: variant.size,
          inStock: variant.inStock,
          remaining: variant.remaining,
          id: variant.id,
        })),
    [product.variants, colorSlug],
  );

  const selected = product.variants.find(
    (variant) => variant.color.slug === colorSlug && variant.size === size,
  );

  const price = selected?.price ?? product.price;
  // A sold-out size can be chosen, to ask to be told when it is back.
  const soldOut = selected !== undefined && !selected.inStock;
  const anyInStock = sizesForColor.some((option) => option.inStock);

  return (
    <div className="space-y-8">
      <div>
        <p className="flex items-baseline gap-3 text-lg text-white">
          {formatPaise(price)}
          {product.compareAtPrice && (
            <span className="text-caelens-muted text-base line-through">
              {formatPaise(product.compareAtPrice)}
            </span>
          )}
        </p>
        <p className="text-caelens-muted mt-1 text-xs">Inclusive of all taxes.</p>
      </div>

      {colors.length > 0 && (
        <fieldset>
          <legend className="eyebrow">
            Colour
            <span className="text-caelens-muted ml-2 tracking-normal normal-case">
              {colors.find((color) => color.slug === colorSlug)?.name}
            </span>
          </legend>

          <div className="mt-4 flex flex-wrap gap-3" role="radiogroup" aria-label="Colour">
            {colors.map((color) => (
              <button
                key={color.slug}
                type="button"
                role="radio"
                aria-checked={color.slug === colorSlug}
                aria-label={color.name}
                onClick={() => {
                  setColorSlug(color.slug);
                  // The chosen size may not exist in the new colourway.
                  const stillAvailable = product.variants.some(
                    (variant) => variant.color.slug === color.slug && variant.size === size,
                  );
                  if (!stillAvailable) setSize(null);
                }}
                className={cn(
                  'size-8 rounded-full transition-all duration-200',
                  color.slug === colorSlug
                    ? 'ring-caelens-cream ring-offset-caelens-bg ring-2 ring-offset-4'
                    : 'opacity-70 hover:opacity-100',
                )}
                style={{ backgroundColor: color.hexCode }}
              />
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        {/* The legend stays the fieldset's first child, or it stops naming the
            group; it floats left so the guide link can sit on the same line. */}
        <legend className="eyebrow float-left">Size</legend>
        {sizeChart && (
          <div className="flex justify-end">
            <SizeGuide chart={sizeChart} selectedSize={size} />
          </div>
        )}

        <div
          className="clear-both mt-4 grid grid-cols-5 gap-px pt-4"
          role="radiogroup"
          aria-label="Size"
        >
          {sizesForColor.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={option.size === size}
              aria-label={option.inStock ? undefined : `${option.size}, sold out`}
              onClick={() => setSize(option.size)}
              className={cn(
                'relative -mr-px border py-3.5 text-xs transition-colors',
                option.size === size
                  ? 'border-caelens-cream bg-caelens-cream text-caelens-bg font-medium'
                  : 'border-caelens-line hover:border-caelens-cream hover:z-10',
                !option.inStock && option.size !== size && 'text-caelens-muted/60',
              )}
            >
              {option.size}
              {option.remaining !== null && (
                <span className="mt-0.5 block text-[10px] leading-none opacity-70">
                  {option.remaining} left
                </span>
              )}
              {!option.inStock && (
                <span
                  aria-hidden
                  className="absolute inset-x-2 top-1/2 h-px -rotate-12 bg-current opacity-40"
                />
              )}
            </button>
          ))}
        </div>

        {selected?.remaining != null && (
          <p className="mt-3 text-xs font-medium" role="status">
            Only {selected.remaining} left in {selected.size}.
          </p>
        )}

        {!anyInStock && (
          <p className="text-caelens-muted mt-3 text-xs">
            {colors.length > 1
              ? 'This colourway is out of stock. Try another colour.'
              : 'Out of stock.'}
          </p>
        )}

        {!soldOut && sizesForColor.some((option) => !option.inStock) && (
          <p className="text-caelens-muted mt-3 text-xs">
            Tap a sold-out size to be told when it is back.
          </p>
        )}
      </fieldset>

      {soldOut ? (
        // Keyed so that choosing another size starts a fresh form.
        <NotifyMe key={selected.id} variantId={selected.id} size={selected.size} />
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-4">
            <span id="quantity-label" className="eyebrow">
              Quantity
            </span>
            <div
              role="group"
              aria-labelledby="quantity-label"
              className="border-caelens-line flex items-center rounded-lg border"
            >
              <button
                type="button"
                disabled={quantity <= 1}
                onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                aria-label="One fewer"
                className="text-caelens-muted px-3 py-2 transition-colors hover:text-white disabled:opacity-30"
              >
                <Minus className="size-3.5" />
              </button>
              <span className="min-w-8 text-center text-sm text-white" aria-live="polite">
                {quantity}
              </span>
              <button
                type="button"
                disabled={quantity >= MAX_PER_LINE}
                onClick={() => setQuantity((value) => Math.min(MAX_PER_LINE, value + 1))}
                aria-label="One more"
                className="text-caelens-muted px-3 py-2 transition-colors hover:text-white disabled:opacity-30"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>

          <AddToBag product={product} variant={selected} quantity={quantity} />

          {selected && (
            <p className="text-caelens-muted text-center text-[11px] tracking-[0.18em]">
              {selected.sku}
            </p>
          )}
        </div>
      )}

      <DeliveryCheck />

      <ul className="space-y-2">
        {promises.map((line) => (
          <li key={line} className="text-caelens-muted flex items-center gap-2.5 text-xs">
            <Check className="size-3.5" strokeWidth={1.3} aria-hidden />
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

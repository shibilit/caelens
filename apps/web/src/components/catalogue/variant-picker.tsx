'use client';

import { Check, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatPaise } from '@caelens/shared';

import { SizeGuide } from '@/components/catalogue/size-guide';
import { shapeForCategory } from '@/components/home/garment-silhouette';
import { AddToBag } from '@/features/cart/components/add-to-bag';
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
export function VariantPicker({ product }: { product: ProductDetail }) {
  const colors = useMemo(() => {
    const seen = new Map<string, ProductDetail['variants'][number]['color']>();
    for (const variant of product.variants) seen.set(variant.color.slug, variant.color);
    return [...seen.values()];
  }, [product.variants]);

  const [colorSlug, setColorSlug] = useState(colors[0]?.slug ?? '');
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
        .map((variant) => ({ size: variant.size, inStock: variant.inStock, id: variant.id })),
    [product.variants, colorSlug],
  );

  const selected = product.variants.find(
    (variant) => variant.color.slug === colorSlug && variant.size === size,
  );

  const price = selected?.price ?? product.price;
  const anyInStock = sizesForColor.some((option) => option.inStock);

  return (
    <div className="space-y-8">
      <div>
        <p className="flex items-baseline gap-3 text-2xl font-semibold text-white">
          {formatPaise(price)}
          {product.compareAtPrice && (
            <span className="text-caelens-cream/40 text-base line-through">
              {formatPaise(product.compareAtPrice)}
            </span>
          )}
        </p>
        <p className="text-caelens-cream/45 mt-1 text-xs">Inclusive of all taxes.</p>
      </div>

      {colors.length > 0 && (
        <fieldset>
          <legend className="text-caelens-cream/70 text-xs tracking-[0.2em] uppercase">
            Colour
            <span className="text-caelens-cream/45 ml-2 tracking-normal normal-case">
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
        <legend className="text-caelens-cream/70 float-left text-xs tracking-[0.2em] uppercase">
          Size
        </legend>
        {sizeChart && (
          <div className="flex justify-end">
            <SizeGuide chart={sizeChart} selectedSize={size} />
          </div>
        )}

        <div className="clear-both mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
          {sizesForColor.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={option.size === size}
              disabled={!option.inStock}
              onClick={() => setSize(option.size)}
              className={cn(
                'relative min-w-14 rounded-lg border px-4 py-2.5 text-sm transition-colors',
                option.size === size
                  ? 'border-caelens-cream bg-caelens-cream text-caelens-bg font-medium'
                  : 'text-caelens-cream/75 border-white/15 hover:border-white/40',
                !option.inStock &&
                  'text-caelens-cream/25 cursor-not-allowed border-white/8 hover:border-white/8',
              )}
            >
              {option.size}
              {!option.inStock && (
                <span
                  aria-hidden
                  className="absolute inset-x-2 top-1/2 h-px -rotate-12 bg-current opacity-40"
                />
              )}
            </button>
          ))}
        </div>

        {!anyInStock && (
          <p className="text-caelens-cream/50 mt-3 text-xs">
            This colourway is out of stock. Try another colour.
          </p>
        )}
      </fieldset>

      <div className="space-y-3">
        <div className="flex items-center gap-4">
          <span
            id="quantity-label"
            className="text-caelens-cream/70 text-xs tracking-[0.2em] uppercase"
          >
            Quantity
          </span>
          <div
            role="group"
            aria-labelledby="quantity-label"
            className="flex items-center rounded-lg border border-white/12"
          >
            <button
              type="button"
              disabled={quantity <= 1}
              onClick={() => setQuantity((value) => Math.max(1, value - 1))}
              aria-label="One fewer"
              className="text-caelens-cream/70 px-3 py-2 transition-colors hover:text-white disabled:opacity-30"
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
              className="text-caelens-cream/70 px-3 py-2 transition-colors hover:text-white disabled:opacity-30"
            >
              <Plus className="size-3.5" />
            </button>
          </div>
        </div>

        <AddToBag product={product} variant={selected} quantity={quantity} />

        {selected && (
          <p className="text-caelens-cream/40 text-center font-mono text-xs">{selected.sku}</p>
        )}
      </div>

      <ul className="space-y-2 border-t border-white/8 pt-6">
        {[
          'Free delivery on orders over ₹2,000',
          'Easy 7-day returns',
          'Secure payment via Razorpay',
        ].map((line) => (
          <li key={line} className="text-caelens-cream/55 flex items-center gap-2.5 text-sm">
            <Check className="text-caelens-gold size-3.5" aria-hidden />
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

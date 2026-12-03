import Image from 'next/image';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { discountPercent, formatPaise } from '@caelens/shared';

import { GarmentSilhouette, type GarmentShape } from '@/components/home/garment-silhouette';
import type { ProductCard as ProductCardData } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

/**
 * Until photography is uploaded, a card draws its garment as a silhouette in
 * the product's own first colourway. The shape is inferred from the category,
 * which is the only signal available — it is a placeholder, not a guess the
 * code depends on.
 */
const SHAPE_BY_CATEGORY: Record<string, GarmentShape> = {
  shirts: 'shirt',
  't-shirts': 'crew',
  hoodies: 'hoodie',
  trousers: 'pants',
};

export function ProductCard({
  product,
  theme = 'light',
}: {
  product: ProductCardData;
  /** `light` sits on the cream section; `dark` on the storefront background. */
  theme?: 'light' | 'dark';
}) {
  const discount = product.compareAtPrice
    ? discountPercent(product.price, product.compareAtPrice)
    : 0;

  const shape = SHAPE_BY_CATEGORY[product.category.slug] ?? 'shirt';
  const swatch = product.colors[0]?.hexCode ?? '#9b8d7c';
  const isDark = theme === 'dark';

  return (
    <article className="group">
      <div
        className={cn(
          'relative aspect-[3/4] overflow-hidden rounded-xl',
          isDark
            ? 'bg-[linear-gradient(180deg,#241f1a,#1b1715)]'
            : 'bg-[linear-gradient(180deg,#fbf8f4,#ece4d8)]',
        )}
      >
        <Link href={`/products/${product.slug}`} className="absolute inset-0 z-10">
          <span className="sr-only">{product.name}</span>
        </Link>

        {product.primaryImage ? (
          <Image
            src={product.primaryImage.url}
            alt={product.primaryImage.altText || product.name}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1280px) 25vw, 320px"
            className="object-cover transition-transform duration-700 group-hover:scale-105"
          />
        ) : (
          <>
            <div
              aria-hidden
              className={cn(
                'absolute inset-0',
                isDark
                  ? 'bg-[radial-gradient(circle_at_50%_20%,rgba(255,255,255,0.08),transparent_55%)]'
                  : 'bg-[radial-gradient(circle_at_50%_15%,rgba(255,255,255,0.75),transparent_55%)]',
              )}
            />
            <GarmentSilhouette
              shape={shape}
              color={swatch}
              className="absolute inset-0 size-full p-5 drop-shadow-[0_10px_18px_rgba(23,20,17,0.18)] transition-transform duration-700 group-hover:scale-105"
            />
          </>
        )}

        <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-1.5">
          {!product.inStock && (
            <span className="rounded-pill bg-caelens-ink/85 text-caelens-cream px-2.5 py-1 text-[10px] font-medium">
              Sold out
            </span>
          )}
          {discount > 0 && product.inStock && (
            <span className="rounded-pill bg-caelens-ink text-caelens-cream px-2.5 py-1 text-[10px] font-medium">
              {discount}% off
            </span>
          )}
          {product.isFeatured && discount === 0 && product.inStock && (
            <span className="rounded-pill text-caelens-ink bg-caelens-light/90 px-2.5 py-1 text-[10px] font-medium">
              Featured
            </span>
          )}
        </div>

        <button
          type="button"
          aria-label={`Save ${product.name} to your wishlist`}
          className="text-caelens-ink/70 hover:text-caelens-ink bg-caelens-light/80 hover:bg-caelens-light absolute top-3 right-3 z-20 flex size-7 items-center justify-center rounded-full backdrop-blur transition-colors"
        >
          <Heart className="size-3.5" strokeWidth={1.6} />
        </button>
      </div>

      <div className="mt-3">
        <p
          className={cn(
            'text-[11px] tracking-wider uppercase',
            isDark ? 'text-caelens-cream/40' : 'text-caelens-ink/45',
          )}
        >
          {product.category.name}
        </p>

        <h3
          className={cn(
            'mt-1 text-sm font-medium',
            isDark ? 'text-caelens-cream' : 'text-caelens-ink',
          )}
        >
          <Link href={`/products/${product.slug}`} className="hover:underline">
            {product.name}
          </Link>
        </h3>

        <p
          className={cn(
            'mt-1 flex items-baseline gap-2 text-sm',
            isDark ? 'text-caelens-cream' : 'text-caelens-ink',
          )}
        >
          {formatPaise(product.price)}
          {product.compareAtPrice && (
            <span
              className={cn(
                'text-xs line-through',
                isDark ? 'text-caelens-cream/40' : 'text-caelens-ink/40',
              )}
            >
              {formatPaise(product.compareAtPrice)}
            </span>
          )}
        </p>

        {product.colors.length > 1 && (
          <ul className="mt-2 flex items-center gap-1.5" aria-label="Available colours">
            {product.colors.slice(0, 5).map((color) => (
              <li
                key={color.slug}
                title={color.name}
                className="size-3 rounded-full ring-1 ring-black/10"
                style={{ backgroundColor: color.hexCode }}
              />
            ))}
            {product.colors.length > 5 && (
              <li
                className={cn(
                  'text-[10px]',
                  isDark ? 'text-caelens-cream/40' : 'text-caelens-ink/40',
                )}
              >
                +{product.colors.length - 5}
              </li>
            )}
          </ul>
        )}
      </div>
    </article>
  );
}

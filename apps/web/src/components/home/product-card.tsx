import Link from 'next/link';
import { Heart } from 'lucide-react';

import { GarmentSilhouette } from '@/components/home/garment-silhouette';
import type { PlaceholderProduct } from '@/data/storefront-placeholders';
import { cn } from '@/lib/utils';

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/**
 * Product tile.
 *
 * The image area is a tinted placeholder keyed to the garment's colourway.
 * M3 swaps it for the real product photograph served from Cloudflare R2 —
 * the card's structure, badges and price formatting stay as they are.
 */
export function ProductCard({ product }: { product: PlaceholderProduct }) {
  return (
    <article className="group">
      <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-[linear-gradient(180deg,#fbf8f4,#ece4d8)]">
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(circle_at_50%_15%,rgba(255,255,255,0.75),transparent_55%)]"
        />
        <GarmentSilhouette
          shape={product.shape}
          color={product.swatch}
          className="absolute inset-0 size-full p-5 drop-shadow-[0_10px_18px_rgba(23,20,17,0.18)] transition-transform duration-700 group-hover:scale-105"
        />

        {product.badge && (
          <span
            className={cn(
              'rounded-pill absolute top-3 left-3 px-2.5 py-1 text-[10px] font-medium',
              product.badge === 'Hot'
                ? 'bg-caelens-ink text-caelens-cream'
                : 'text-caelens-ink bg-white/90',
            )}
          >
            {product.badge}
          </span>
        )}

        <button
          type="button"
          aria-label={`Save ${product.name} to your wishlist`}
          className="text-caelens-ink/70 hover:text-caelens-ink absolute top-3 right-3 flex size-7 items-center justify-center rounded-full bg-white/80 backdrop-blur transition-colors hover:bg-white"
        >
          <Heart className="size-3.5" strokeWidth={1.6} />
        </button>
      </div>

      <div className="mt-3">
        <p className="text-caelens-ink/45 text-[11px] tracking-wider uppercase">
          {product.category}
        </p>
        <h3 className="text-caelens-ink mt-1 text-sm font-medium">
          <Link href={`/products/${product.slug}`} className="hover:underline">
            {product.name}
          </Link>
        </h3>
        <p className="text-caelens-ink mt-1 flex items-baseline gap-2 text-sm">
          {inr.format(product.price)}
          {product.compareAtPrice && (
            <span className="text-caelens-ink/40 text-xs line-through">
              {inr.format(product.compareAtPrice)}
            </span>
          )}
        </p>
      </div>
    </article>
  );
}

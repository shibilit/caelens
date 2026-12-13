import Image from 'next/image';
import Link from 'next/link';
import { discountPercent, formatPaise } from '@caelens/shared';

import { GarmentSilhouette, shapeForCategory } from '@/components/home/garment-silhouette';
import type { ProductCard as ProductCardData } from '@/features/catalogue/types';
import { WishlistButton } from '@/features/wishlist/components/wishlist-button';
import { cn } from '@/lib/utils';

export function ProductCard({
  product,
  theme = 'light',
}: {
  product: ProductCardData;
  /** `light` sits on the white pages; `dark` is for a dark section. */
  theme?: 'light' | 'dark';
}) {
  const discount = product.compareAtPrice
    ? discountPercent(product.price, product.compareAtPrice)
    : 0;

  // Until photography is uploaded, the garment is drawn as a silhouette in the
  // product's own first colourway.
  const shape = shapeForCategory(product.category.slug);
  const swatch = product.colors[0]?.hexCode ?? '#9b8d7c';
  const isDark = theme === 'dark';

  const badge = !product.inStock
    ? 'Sold out'
    : discount > 0
      ? `${discount}% off`
      : product.isFeatured
        ? 'Featured'
        : null;

  return (
    <article className="group">
      <div
        className={cn(
          'relative aspect-[3/4] overflow-hidden',
          isDark ? 'bg-[linear-gradient(180deg,#241f1a,#1b1715)]' : 'bg-caelens-surface',
        )}
      >
        <Link href={`/products/${product.slug}`} tabIndex={-1} className="absolute inset-0 z-10">
          <span className="sr-only">{product.name}</span>
        </Link>

        {product.primaryImage ? (
          <Image
            src={product.primaryImage.url}
            alt={product.primaryImage.altText || product.name}
            fill
            sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 380px"
            className="object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <GarmentSilhouette
            shape={shape}
            color={swatch}
            className="absolute inset-0 size-full p-[12%] transition-transform duration-[900ms] ease-out group-hover:scale-[1.04]"
          />
        )}

        {badge && (
          <span className="eyebrow text-caelens-ink pointer-events-none absolute top-3 left-3 !text-[9px]">
            {badge}
          </span>
        )}

        <WishlistButton
          className="absolute right-0 bottom-0 z-20"
          item={{
            productId: product.id,
            slug: product.slug,
            name: product.name,
            categoryName: product.category.name,
            categorySlug: product.category.slug,
            price: product.price,
            colorHex: swatch,
            imageUrl: product.primaryImage?.url ?? null,
          }}
        />
      </div>

      <div className={cn('mt-4 px-1 lg:px-0', isDark ? 'text-caelens-cream' : 'text-caelens-ink')}>
        <h3 className="text-[13px] leading-snug">
          <Link href={`/products/${product.slug}`} className="link-line">
            {product.name}
          </Link>
        </h3>

        <p className="mt-1.5 flex flex-wrap items-baseline gap-2 text-[13px]">
          {formatPaise(product.price)}
          {product.compareAtPrice && (
            <span className="text-caelens-muted line-through">
              {formatPaise(product.compareAtPrice)}
            </span>
          )}
        </p>

        {product.colors.length > 1 && (
          <ul className="mt-2.5 flex items-center gap-1.5" aria-label="Available colours">
            {product.colors.slice(0, 5).map((color) => (
              <li
                key={color.slug}
                title={color.name}
                className="size-2.5 rounded-full ring-1 ring-black/15"
                style={{ backgroundColor: color.hexCode }}
              >
                <span className="sr-only">{color.name}</span>
              </li>
            ))}
            {product.colors.length > 5 && (
              <li className="text-caelens-muted text-[10px]">+{product.colors.length - 5}</li>
            )}
          </ul>
        )}
      </div>
    </article>
  );
}

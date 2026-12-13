import Image from 'next/image';
import Link from 'next/link';
import { discountPercent, formatPaise } from '@caelens/shared';

import type { ProductCard as ProductCardData } from '@/features/catalogue/types';
import { WishlistButton } from '@/features/wishlist/components/wishlist-button';
import { demoPhoto } from '@/lib/demo-photos';
import { cn } from '@/lib/utils';

export function ProductCard({
  product,
  theme = 'light',
  quiet = false,
}: {
  /** Leaves off the "Featured" label, for rows that are already a selection. */
  quiet?: boolean;
  product: ProductCardData;
  /** `light` sits on the white pages; `dark` is for a dark section. */
  theme?: 'light' | 'dark';
}) {
  const discount = product.compareAtPrice
    ? discountPercent(product.price, product.compareAtPrice)
    : 0;

  const swatch = product.colors[0]?.hexCode ?? '#9b8d7c';
  const image = product.primaryImage?.url ?? demoPhoto(product.name, product.category.slug);
  const isDark = theme === 'dark';

  const badge = !product.inStock
    ? 'Sold out'
    : discount > 0
      ? `${discount}% off`
      : product.isFeatured && !quiet
        ? 'Featured'
        : null;

  return (
    <article className="group">
      <div
        className={cn(
          'relative aspect-[2/3] overflow-hidden',
          isDark ? 'bg-[linear-gradient(180deg,#241f1a,#1b1715)]' : 'bg-caelens-surface',
        )}
      >
        <Link href={`/products/${product.slug}`} tabIndex={-1} className="absolute inset-0 z-10">
          <span className="sr-only">{product.name}</span>
        </Link>

        <Image
          src={image}
          alt={product.primaryImage?.altText || product.name}
          fill
          sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 380px"
          className="object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.04]"
        />

        {badge && (
          <span className="eyebrow text-caelens-ink pointer-events-none absolute top-3 left-3 !text-[9px]">
            {badge}
          </span>
        )}

        <WishlistButton
          className="absolute top-0 right-0 z-20"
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

      <div
        className={cn(
          'mt-3 grid gap-x-3 gap-y-0.5 px-1 sm:grid-cols-[1fr_auto] lg:px-0',
          isDark ? 'text-caelens-cream' : 'text-caelens-ink',
        )}
      >
        <h3 className="text-sm leading-snug lg:text-[15px]">
          <Link href={`/products/${product.slug}`} className="link-line">
            {product.name}
          </Link>
        </h3>

        <p className="flex flex-wrap items-baseline gap-2 text-sm sm:justify-end lg:text-[15px]">
          {product.compareAtPrice && (
            <span className="text-caelens-muted line-through">
              {formatPaise(product.compareAtPrice)}
            </span>
          )}
          {formatPaise(product.price)}
        </p>

        {product.colors.length > 0 && (
          <p className="text-caelens-muted text-xs">
            {product.colors.length} {product.colors.length === 1 ? 'colour' : 'colours'} available
          </p>
        )}
      </div>
    </article>
  );
}

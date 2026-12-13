'use client';

import Image from 'next/image';
import Link from 'next/link';
import { formatPaise } from '@caelens/shared';

import { GarmentSilhouette, shapeForCategory } from '@/components/home/garment-silhouette';
import { ButtonLink } from '@/components/ui/button';
import { useWishlist } from '@/features/wishlist/store';

export function WishlistContents() {
  const items = useWishlist((state) => state.items);
  const hydrated = useWishlist((state) => state.hydrated);
  const remove = useWishlist((state) => state.remove);

  if (!hydrated) return <div className="bg-caelens-surface h-64 animate-pulse" />;

  if (items.length === 0) {
    return (
      <div className="space-y-8 py-10 text-center">
        <p className="text-caelens-muted text-sm">
          Nothing saved yet. Tap the heart on a piece to keep it here.
        </p>
        <ButtonLink href="/shop">Browse the shop</ButtonLink>
      </div>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-10 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-5">
      {items.map((item) => (
        <li key={item.productId}>
          <Link href={`/products/${item.slug}`} className="group block">
            <div className="bg-caelens-surface relative aspect-[3/4] overflow-hidden">
              {item.imageUrl ? (
                <Image
                  src={item.imageUrl}
                  alt=""
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                  className="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              ) : (
                <GarmentSilhouette
                  shape={shapeForCategory(item.categorySlug)}
                  color={item.colorHex}
                  className="absolute inset-0 size-full p-6"
                />
              )}
            </div>
            <p className="mt-4 text-sm">{item.name}</p>
            <p className="text-caelens-muted mt-1 text-sm">{formatPaise(item.price)}</p>
          </Link>
          <button
            type="button"
            onClick={() => remove(item.productId)}
            className="eyebrow link-rule text-caelens-muted mt-3"
          >
            Remove<span className="sr-only"> {item.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

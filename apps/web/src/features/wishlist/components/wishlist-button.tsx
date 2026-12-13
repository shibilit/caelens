'use client';

import { Heart } from 'lucide-react';

import { useWishlist, type WishlistItem } from '@/features/wishlist/store';
import { cn } from '@/lib/utils';

export function WishlistButton({ item, className }: { item: WishlistItem; className?: string }) {
  const toggle = useWishlist((state) => state.toggle);
  const saved = useWishlist(
    (state) => state.hydrated && state.items.some((entry) => entry.productId === item.productId),
  );

  return (
    <button
      type="button"
      onClick={() => toggle(item)}
      aria-pressed={saved}
      aria-label={
        saved ? `Remove ${item.name} from your wishlist` : `Save ${item.name} to your wishlist`
      }
      className={cn(
        'text-caelens-cream flex size-10 items-center justify-center transition-transform duration-200 active:scale-90',
        className,
      )}
    >
      <Heart className={cn('size-4', saved && 'fill-current')} strokeWidth={1.4} aria-hidden />
    </button>
  );
}

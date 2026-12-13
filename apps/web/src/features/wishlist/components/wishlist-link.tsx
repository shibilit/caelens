'use client';

import Link from 'next/link';
import { Heart } from 'lucide-react';

import { useWishlist } from '@/features/wishlist/store';

/** The header's way into the saved pieces, with how many there are. */
export function WishlistLink() {
  const count = useWishlist((state) => (state.hydrated ? state.items.length : 0));

  return (
    <Link
      href="/wishlist"
      aria-label={count > 0 ? `Your wishlist, ${count} saved` : 'Your wishlist'}
      className="relative flex size-9 items-center justify-center transition-opacity hover:opacity-60"
    >
      <Heart className="size-[18px]" strokeWidth={1.3} aria-hidden />
      {count > 0 && (
        <span className="bg-caelens-cream text-caelens-bg absolute top-0.5 right-0 flex size-[14px] items-center justify-center rounded-full text-[9px] font-medium">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}

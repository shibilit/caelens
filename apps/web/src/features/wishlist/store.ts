'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * A saved piece: a snapshot of what was on the card, so the list reads
 * without asking the server. Kept in this browser only.
 */
export interface WishlistItem {
  productId: string;
  slug: string;
  name: string;
  categoryName: string;
  categorySlug: string;
  /** Paise, as displayed when it was saved. */
  price: number;
  colorHex: string;
  imageUrl: string | null;
}

interface WishlistState {
  items: WishlistItem[];
  /** False until the saved list has been read back. */
  hydrated: boolean;
  toggle: (item: WishlistItem) => void;
  remove: (productId: string) => void;
}

export const useWishlist = create<WishlistState>()(
  persist(
    (set) => ({
      items: [],
      hydrated: false,
      toggle: (item) =>
        set((state) => ({
          items: state.items.some((entry) => entry.productId === item.productId)
            ? state.items.filter((entry) => entry.productId !== item.productId)
            : [item, ...state.items],
        })),
      remove: (productId) =>
        set((state) => ({ items: state.items.filter((entry) => entry.productId !== productId) })),
    }),
    {
      name: 'caelens.wishlist',
      partialize: (state) => ({ items: state.items }),
      onRehydrateStorage: () => (state) => {
        if (state) state.hydrated = true;
      },
    },
  ),
);

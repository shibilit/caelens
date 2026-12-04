'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * A line in the bag.
 *
 * It holds a snapshot of what was shown — name, size, colour, price — so the
 * bag still reads correctly if the product is renamed or repriced while the
 * shopper is away. The snapshot is for display only: M6's checkout revalidates
 * every price and stock level against the database before an order exists,
 * because a price held in a browser is a price the customer can edit.
 */
export interface CartLine {
  variantId: string;
  productId: string;
  productName: string;
  productSlug: string;
  sku: string;
  size: string;
  colorName: string;
  colorHex: string;
  /** Paise, as displayed when it was added. */
  unitPrice: number;
  quantity: number;
  imageUrl: string | null;
}

/** A shopper cannot order more than this of one variant without talking to us. */
const MAX_PER_LINE = 10;

interface CartState {
  lines: CartLine[];
  /** The drawer is UI state, but it belongs with the thing it shows. */
  isOpen: boolean;
  /** False until the persisted bag has been read back. */
  hydrated: boolean;
  /**
   * The coupon the shopper typed, as typed. Only a request: the server
   * decides at every quote whether it applies and what it is worth, so a
   * code kept here can never discount anything by itself.
   */
  couponCode: string | null;

  /**
   * Adds a line, or more of one already in the bag. Opens the drawer unless
   * told not to — Buy now goes straight to checkout instead.
   */
  add: (line: Omit<CartLine, 'quantity'>, quantity?: number, options?: { open?: boolean }) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
  setCoupon: (code: string | null) => void;
  open: () => void;
  close: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      isOpen: false,
      hydrated: false,
      couponCode: null,

      add: (line, quantity = 1, options = {}) =>
        set((state) => {
          const existing = state.lines.find((entry) => entry.variantId === line.variantId);

          const lines = existing
            ? state.lines.map((entry) =>
                entry.variantId === line.variantId
                  ? { ...entry, quantity: Math.min(MAX_PER_LINE, entry.quantity + quantity) }
                  : entry,
              )
            : [...state.lines, { ...line, quantity: Math.min(MAX_PER_LINE, quantity) }];

          return { lines, isOpen: options.open ?? true };
        }),

      setQuantity: (variantId, quantity) =>
        set((state) => ({
          // Setting a line to zero removes it, which is what the minus button
          // at quantity one should do.
          lines:
            quantity <= 0
              ? state.lines.filter((entry) => entry.variantId !== variantId)
              : state.lines.map((entry) =>
                  entry.variantId === variantId
                    ? { ...entry, quantity: Math.min(MAX_PER_LINE, quantity) }
                    : entry,
                ),
        })),

      remove: (variantId) =>
        set((state) => ({ lines: state.lines.filter((entry) => entry.variantId !== variantId) })),

      // An order placed empties the bag, and the coupon went with it.
      clear: () => set({ lines: [], couponCode: null }),
      setCoupon: (code) => set({ couponCode: code?.trim() ? code.trim() : null }),
      open: () => set({ isOpen: true }),
      close: () => set({ isOpen: false }),
    }),
    {
      name: 'caelens.bag',
      // The drawer should not be open because it was open yesterday.
      partialize: (state) => ({ lines: state.lines, couponCode: state.couponCode }),
      onRehydrateStorage: () => (state) => {
        if (state) state.hydrated = true;
      },
    },
  ),
);

/** Total items, for the badge in the header. */
export function countItems(lines: CartLine[]): number {
  return lines.reduce((total, line) => total + line.quantity, 0);
}

/** Subtotal in paise. Delivery and discounts are applied at checkout in M6. */
export function subtotal(lines: CartLine[]): number {
  return lines.reduce((total, line) => total + line.unitPrice * line.quantity, 0);
}

export { MAX_PER_LINE };

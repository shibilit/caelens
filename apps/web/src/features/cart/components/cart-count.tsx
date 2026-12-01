'use client';

import { countItems, useCart } from '@/features/cart/store';

/**
 * The badge on the header's bag icon.
 *
 * Renders nothing until the persisted bag has been read back, so the server
 * markup and the first client render agree. Showing a stale zero and then
 * flicking to three is worse than showing nothing for a frame.
 */
export function CartCount() {
  const lines = useCart((state) => state.lines);
  const hydrated = useCart((state) => state.hydrated);

  const count = countItems(lines);

  if (!hydrated || count === 0) return null;

  return (
    <span className="bg-caelens-gold text-caelens-ink absolute -top-1.5 -right-1.5 flex size-[15px] items-center justify-center rounded-full text-[9px] font-semibold">
      {count > 9 ? '9+' : count}
    </span>
  );
}

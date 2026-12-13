'use client';

import { useRouter } from 'next/navigation';
import { Check, ShoppingBag, Zap } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useCart, type CartLine } from '@/features/cart/store';
import type { ProductDetail, ProductVariant } from '@/features/catalogue/types';

function lineFor(product: ProductDetail, variant: ProductVariant): Omit<CartLine, 'quantity'> {
  return {
    variantId: variant.id,
    productId: product.id,
    productName: product.name,
    productSlug: product.slug,
    sku: variant.sku,
    size: variant.size,
    colorName: variant.color.name,
    colorHex: variant.color.hexCode,
    unitPrice: variant.price,
    imageUrl: product.images[0]?.url ?? null,
  };
}

/**
 * Add to Bag and Buy now, for the selected variant.
 *
 * Both are disabled until a size is chosen, and when the chosen one is out of
 * stock — the label says which, rather than leaving a dead button to be
 * poked at. Neither decides a price: checkout asks the server for that.
 */
export function AddToBag({
  product,
  variant,
  quantity = 1,
}: {
  product: ProductDetail;
  variant: ProductVariant | undefined;
  quantity?: number;
}) {
  const router = useRouter();
  const add = useCart((state) => state.add);
  const setQuantity = useCart((state) => state.setQuantity);
  const [justAdded, setJustAdded] = useState(false);
  const [buying, setBuying] = useState(false);

  const disabled = !variant || !variant.inStock || buying;

  return (
    <div className="grid gap-2">
      <Button
        type="button"
        disabled={disabled}
        className="w-full py-4 active:scale-[0.99]"
        onClick={() => {
          if (!variant) return;

          add(lineFor(product, variant), quantity);

          setJustAdded(true);
          window.setTimeout(() => setJustAdded(false), 2000);
        }}
      >
        {justAdded ? <Check className="size-4" /> : <ShoppingBag className="size-4" />}
        {!variant
          ? 'Select a size'
          : !variant.inStock
            ? 'Out of stock'
            : justAdded
              ? 'Added'
              : 'Add to Bag'}
      </Button>

      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        className="w-full py-4 active:scale-[0.99]"
        onClick={() => {
          if (!variant) return;
          setBuying(true);

          // "Buy now" means this many, so a line already in the bag is set to
          // the chosen quantity rather than added to: pressing it twice, or
          // after Add to Bag, must not double the order. Anything else in the
          // bag stays, and checkout lists it.
          const inBag = useCart.getState().lines.some((line) => line.variantId === variant.id);
          if (inBag) setQuantity(variant.id, quantity);
          else add(lineFor(product, variant), quantity, { open: false });

          router.push('/checkout');
        }}
      >
        {buying ? <Spinner /> : <Zap className="size-4" />}
        Buy now
      </Button>
    </div>
  );
}

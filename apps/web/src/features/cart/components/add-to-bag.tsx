'use client';

import { Check, ShoppingBag } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { useCart } from '@/features/cart/store';
import type { ProductDetail, ProductVariant } from '@/features/catalogue/types';

/**
 * Adds the selected variant to the bag.
 *
 * Disabled until a size is chosen, and when the chosen one is out of stock —
 * the label says which, rather than leaving a dead button to be poked at.
 */
export function AddToBag({
  product,
  variant,
}: {
  product: ProductDetail;
  variant: ProductVariant | undefined;
}) {
  const add = useCart((state) => state.add);
  const [justAdded, setJustAdded] = useState(false);

  const disabled = !variant || !variant.inStock;

  return (
    <Button
      type="button"
      disabled={disabled}
      className="w-full py-4"
      onClick={() => {
        if (!variant) return;

        add({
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
        });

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
  );
}

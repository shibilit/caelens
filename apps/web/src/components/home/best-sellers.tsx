import { ProductShelf } from '@/components/home/product-shelf';
import type { ProductCard as ProductCardData } from '@/features/catalogue/types';

/**
 * What has actually sold most over the last 90 days.
 *
 * Renders nothing until something has sold: a "Best Sellers" row filled with
 * the newest products would be a claim the shop cannot back.
 */
export function BestSellers({ products }: { products: ProductCardData[] }) {
  if (products.length === 0) return null;

  return (
    <ProductShelf
      id="best-sellers"
      title="Best Sellers"
      subtitle="What customers come back for."
      href="/shop"
      products={products}
      empty=""
      className="border-caelens-ink/8 border-t pt-20"
    />
  );
}

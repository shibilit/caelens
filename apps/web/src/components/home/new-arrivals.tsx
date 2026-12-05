import { ProductShelf } from '@/components/home/product-shelf';
import type { ProductCard as ProductCardData } from '@/features/catalogue/types';

export function NewArrivals({ products }: { products: ProductCardData[] }) {
  return (
    <ProductShelf
      id="new-arrivals"
      title="New Arrivals"
      subtitle="Fresh styles, just in."
      href="/shop?sort=newest"
      products={products}
      empty="Nothing published yet. Add products from the dashboard."
    />
  );
}

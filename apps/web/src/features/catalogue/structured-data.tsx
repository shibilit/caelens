import type { ProductDetail } from '@/features/catalogue/types';

/**
 * Product structured data, for search results that show price and stock.
 *
 * Every figure comes from the same product the page renders, so the snippet
 * a search engine shows cannot disagree with the page it links to — Google
 * penalises listings whose structured price differs from the visible one.
 */
export function productJsonLd(product: ProductDetail, url: string, baseUrl: string) {
  const absolute = (src: string) =>
    /^https?:\/\//.test(src) ? src : `${baseUrl}${src.startsWith('/') ? '' : '/'}${src}`;

  const prices = product.variants.map((variant) => variant.price);
  const low = prices.length > 0 ? Math.min(...prices) : product.price;
  const high = prices.length > 0 ? Math.max(...prices) : product.price;
  const inStock = product.variants.some((variant) => variant.inStock);

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.shortDescription ?? product.description.slice(0, 300),
    sku: product.variants[0]?.sku,
    url,
    image: product.images.map((image) => absolute(image.url)),
    brand: { '@type': 'Brand', name: 'CAELENS' },
    ...(product.material ? { material: product.material } : {}),
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'INR',
      // Rupees, as decimals — schema.org wants the unit, not paise.
      lowPrice: (low / 100).toFixed(2),
      highPrice: (high / 100).toFixed(2),
      offerCount: product.variants.length,
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url,
    },
  };
}

/**
 * Renders JSON-LD safely.
 *
 * `JSON.stringify` does not escape `<`, so a product description containing
 * `</script>` would end the tag early and let the rest run as markup. Escaping
 * every `<` as its JSON unicode escape keeps the data inert while remaining
 * valid JSON.
 */
export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      // Safe: `<` is escaped below, so the data cannot close the tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

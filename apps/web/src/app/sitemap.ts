import type { MetadataRoute } from 'next';

import { fetchCategories, fetchProducts } from '@/features/catalogue/api';
import type { ProductCard } from '@/features/catalogue/types';
import { siteUrl } from '@/lib/env';

/** Rebuilt hourly: new products should be findable the same day, not instantly. */
export const revalidate = 3600;

/** The API's page limit. */
const PAGE_SIZE = 60;
/** A ceiling on pages walked, so a runaway catalogue cannot hang the build. */
const MAX_PAGES = 50;

/**
 * Pages a search engine should know about.
 *
 * Only what a shopper can reach: published products, active collections and
 * the information pages. Checkout, the bag, accounts, order pages and the
 * dashboard are deliberately absent — they are either private or worthless in
 * a search result, and robots.ts keeps crawlers out of them as well.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl.replace(/\/$/, '');
  const now = new Date();

  const [products, categories] = await Promise.all([allProducts(), fetchCategories()]);

  const fixed: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/shop`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/collections`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/lookbook`, lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
    ...[
      'about',
      'contact',
      'faq',
      'shipping-policy',
      'return-policy',
      'privacy-policy',
      'terms-and-conditions',
      'track-order',
    ].map((path) => ({
      url: `${base}/${path}`,
      changeFrequency: 'monthly' as const,
      priority: 0.3,
    })),
  ];

  const collections = categories
    .filter((category) => category.isActive && category.productCount > 0)
    .map((category) => ({
      url: `${base}/collections/${category.slug}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    }));

  const productUrls = products.map((product) => ({
    url: `${base}/products/${product.slug}`,
    lastModified: product.publishedAt ? new Date(product.publishedAt) : now,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
    ...(product.primaryImage ? { images: [absolute(base, product.primaryImage.url)] } : {}),
  }));

  return [...fixed, ...collections, ...productUrls];
}

/** Every published product, a page at a time. */
async function allProducts(): Promise<ProductCard[]> {
  const products: ProductCard[] = [];

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await fetchProducts({ page, pageSize: PAGE_SIZE, sort: 'newest' });
    products.push(...result.items);

    if (!result.meta.hasNextPage) break;
  }

  return products;
}

/** Image rows may hold a path (local uploads) or a full URL (R2). */
function absolute(base: string, url: string): string {
  return /^https?:\/\//.test(url) ? url : `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}

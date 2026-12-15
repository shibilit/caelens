import 'server-only';

import { formatPaise, RETURN_WINDOW_DAYS } from '@caelens/shared';

import { getServerApiUrl } from '@/lib/env';
import type {
  CategorySummary,
  ColorSummary,
  CurrentAnnouncement,
  FeaturedCoupon,
  FilterOptions,
  Paginated,
  ProductCard,
  ProductDetail,
} from './types';

/** Catalogue content changes rarely; a minute of staleness is cheaper than a round trip per visitor. */
const CATALOGUE_REVALIDATE = 60;

async function get<T>(path: string, fallback: T, tag: string): Promise<T> {
  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}${path}`, {
      next: { revalidate: CATALOGUE_REVALIDATE, tags: ['catalogue', tag] },
      signal: AbortSignal.timeout(6000),
      headers: { accept: 'application/json' },
    });

    if (!response.ok) return fallback;
    return (await response.json()) as T;
  } catch {
    // A slow or unreachable API must not blank the whole page; the caller
    // renders an empty state instead.
    return fallback;
  }
}

/** Same request, but a missing product is a 404 page rather than a fallback. */
async function getOrNull<T>(path: string, tag: string): Promise<T | null> {
  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}${path}`, {
      next: { revalidate: CATALOGUE_REVALIDATE, tags: ['catalogue', tag] },
      signal: AbortSignal.timeout(6000),
      headers: { accept: 'application/json' },
    });

    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export interface ProductSearchParams {
  category?: string;
  colors?: string[];
  sizes?: string[];
  minPrice?: number;
  maxPrice?: number;
  q?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  featured?: boolean;
}

export function buildProductQuery(params: ProductSearchParams): string {
  const query = new URLSearchParams();

  if (params.category) query.set('category', params.category);
  if (params.colors?.length) query.set('colors', params.colors.join(','));
  if (params.sizes?.length) query.set('sizes', params.sizes.join(','));
  if (params.minPrice !== undefined) query.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined) query.set('maxPrice', String(params.maxPrice));
  if (params.q) query.set('q', params.q);
  if (params.sort) query.set('sort', params.sort);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  if (params.featured) query.set('featured', 'true');

  const search = query.toString();
  return search ? `?${search}` : '';
}

const EMPTY_PAGE: Paginated<ProductCard> = {
  items: [],
  meta: { page: 1, pageSize: 0, totalItems: 0, totalPages: 1, hasNextPage: false },
};

export async function fetchProducts(
  params: ProductSearchParams = {},
): Promise<Paginated<ProductCard>> {
  return get(`/products${buildProductQuery(params)}`, EMPTY_PAGE, 'products');
}

export async function fetchProduct(slug: string): Promise<ProductDetail | null> {
  return getOrNull<ProductDetail>(`/products/${encodeURIComponent(slug)}`, `product:${slug}`);
}

export async function fetchRelated(slug: string): Promise<ProductCard[]> {
  return get<ProductCard[]>(`/products/${encodeURIComponent(slug)}/related`, [], 'products');
}

/** Published products that have sold most lately; empty until something has. */
export async function fetchBestSellers(): Promise<ProductCard[]> {
  return get<ProductCard[]>('/products/best-sellers', [], 'products');
}

/**
 * The coupon chosen for the homepage banner, or null when there is none or it
 * is not live. Cached like the catalogue, so a coupon that ends can show for
 * up to a minute after; the bag checks it afresh, so nobody is charged wrong.
 */
export async function fetchFeaturedCoupon(): Promise<FeaturedCoupon | null> {
  const body = await get<{ coupon: FeaturedCoupon | null }>(
    '/coupons/featured',
    { coupon: null },
    'coupons',
  );
  return body.coupon;
}

/** What the owner set for the strip above the header, or null for nothing of their own. */
export async function fetchAnnouncement(): Promise<CurrentAnnouncement | null> {
  const body = await get<{ announcement: CurrentAnnouncement | null }>(
    '/announcements/current',
    { announcement: null },
    'announcement',
  );
  return body.announcement;
}

export async function fetchCategories(): Promise<CategorySummary[]> {
  return get<CategorySummary[]>('/categories', [], 'categories');
}

/** The delivery terms and payment ways the product page may speak of. */
export async function fetchShopPromises(): Promise<string[]> {
  const [zones, options] = await Promise.all([
    get<Array<{ freeAbovePaise: number | null; codAvailable: boolean; codFeePaise: number }>>(
      '/shipping/zones',
      [],
      'shipping',
    ),
    get<{ onlinePayments: boolean }>('/checkout/options', { onlinePayments: false }, 'checkout'),
  ]);

  // Only what holds at every address is said without a PIN code.
  const thresholds = zones.map((zone) => zone.freeAbovePaise);
  const freeAbove =
    zones.length > 0 && thresholds.every((value) => value !== null)
      ? Math.max(...(thresholds as number[]))
      : null;
  const cashOffered = zones.some((zone) => zone.codAvailable);
  const cashCosts = zones.some((zone) => zone.codAvailable && zone.codFeePaise > 0);

  return [
    // The highest threshold: a PIN code may get it free sooner, never later.
    freeAbove !== null &&
      `Free standard delivery anywhere on orders over ${formatPaise(freeAbove)}`,
    `Returns within ${RETURN_WINDOW_DAYS} days of delivery`,
    options.onlinePayments && 'Secure payment via Razorpay',
    cashOffered &&
      (options.onlinePayments && cashCosts
        ? 'Cash on delivery may cost extra; paying online avoids it'
        : 'Cash on delivery available'),
  ].filter((line): line is string => Boolean(line));
}

/** The collections a shopper is offered: switched on, with something to buy. */
export async function fetchShopCategories(): Promise<CategorySummary[]> {
  const categories = await fetchCategories();
  return categories.filter((category) => category.isActive && category.productCount > 0);
}

export async function fetchColors(): Promise<ColorSummary[]> {
  return get<ColorSummary[]>('/colors', [], 'colors');
}

export async function fetchFilterOptions(category?: string): Promise<FilterOptions> {
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  return get<FilterOptions>(
    `/products/filters${query}`,
    { sizes: [], colors: [], priceRange: { min: 0, max: 0 } },
    'filters',
  );
}

export async function fetchCollection(
  slug: string,
  params: ProductSearchParams = {},
): Promise<{ category: CategorySummary; products: Paginated<ProductCard> } | null> {
  return getOrNull(
    `/collections/${encodeURIComponent(slug)}${buildProductQuery(params)}`,
    `collection:${slug}`,
  );
}

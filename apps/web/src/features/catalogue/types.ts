export type ProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface CategorySummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  position: number;
  isActive: boolean;
  productCount: number;
}

export interface ColorSummary {
  id: string;
  name: string;
  slug: string;
  hexCode: string;
  position: number;
  isActive: boolean;
}

export interface ProductCard {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  category: { name: string; slug: string };
  /** Paise. */
  price: number;
  compareAtPrice: number | null;
  isFeatured: boolean;
  publishedAt: string | null;
  inStock: boolean;
  colors: Array<{ name: string; slug: string; hexCode: string }>;
  sizes: string[];
  primaryImage: { url: string; altText: string } | null;
}

export interface ProductVariant {
  id: string;
  sku: string;
  size: string;
  /** Paise. */
  price: number;
  inStock: boolean;
  /** How many are left, given only once they are few. */
  remaining: number | null;
  color: { id: string; name: string; slug: string; hexCode: string };
}

export interface ProductDetail extends Omit<ProductCard, 'primaryImage'> {
  description: string;
  material: string | null;
  careInstructions: string | null;
  images: Array<{
    id: string;
    url: string;
    altText: string;
    position: number;
    isPrimary: boolean;
    colorSlug: string | null;
  }>;
  variants: ProductVariant[];
}

export interface FilterOptions {
  sizes: string[];
  colors: Array<{ name: string; slug: string; hexCode: string }>;
  /** Paise. */
  priceRange: { min: number; max: number };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
}

export interface Paginated<T> {
  items: T[];
  meta: PaginationMeta;
}

/** The line in the strip above the header, while one is live. */
export interface CurrentAnnouncement {
  message: string;
  /** A page on this site, or an https address. Null for plain text. */
  linkUrl: string | null;
}

/** The coupon the homepage advertises, while it is live. */
export interface FeaturedCoupon {
  code: string;
  description: string;
  /** When the offer ends, if it does. */
  endsAt: string | null;
  /** Paise. The goods must come to at least this. */
  minSubtotalPaise: number;
}

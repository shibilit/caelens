import type { LucideIcon } from 'lucide-react';

import type { GarmentShape } from '@/components/home/garment-silhouette';
import { Footprints, Glasses, Layers, Shirt, ShoppingBag, Sparkles, Wind } from 'lucide-react';

/**
 * Placeholder catalogue content for the storefront shell.
 *
 * These are *not* products. They exist so the homepage layout, filters and
 * cards can be designed and reviewed before the catalogue exists. M3 replaces
 * every value here with real data from `GET /api/v1/products`.
 */

export interface CategoryChip {
  id: string;
  label: string;
  icon: LucideIcon;
  href: string;
}

export const CATEGORY_CHIPS: CategoryChip[] = [
  { id: 'all', label: 'All', icon: Sparkles, href: '/shop' },
  { id: 'shirts', label: 'Shirts', icon: Shirt, href: '/collections/shirts' },
  { id: 't-shirts', label: 'T-Shirts', icon: Shirt, href: '/collections/t-shirts' },
  { id: 'pants', label: 'Pants', icon: Footprints, href: '/collections/pants' },
  { id: 'jackets', label: 'Jackets', icon: Wind, href: '/collections/jackets' },
  { id: 'hoodies', label: 'Hoodies', icon: Layers, href: '/collections/hoodies' },
  { id: 'shorts', label: 'Shorts', icon: ShoppingBag, href: '/collections/shorts' },
  { id: 'accessories', label: 'Accessories', icon: Glasses, href: '/collections/accessories' },
];

export interface PlaceholderProduct {
  id: string;
  name: string;
  slug: string;
  category: string;
  price: number;
  compareAtPrice?: number;
  badge?: 'New' | 'Hot';
  /** Fabric colour, used to tint the placeholder tile until photography lands. */
  swatch: string;
  /** Silhouette drawn on the placeholder tile. */
  shape: GarmentShape;
}

export const NEW_ARRIVALS: PlaceholderProduct[] = [
  {
    id: 'pl-1',
    name: 'Structured Overshirt',
    slug: 'structured-overshirt',
    category: 'Shirts',
    price: 2490,
    badge: 'New',
    swatch: '#1c1b1a',
    shape: 'shirt',
  },
  {
    id: 'pl-2',
    name: 'Heavyweight Crew',
    slug: 'heavyweight-crew',
    category: 'T-Shirts',
    price: 1690,
    badge: 'New',
    swatch: '#efe9df',
    shape: 'crew',
  },
  {
    id: 'pl-3',
    name: 'Field Shirt',
    slug: 'field-shirt',
    category: 'Shirts',
    price: 2290,
    compareAtPrice: 2890,
    badge: 'Hot',
    swatch: '#4c5440',
    shape: 'shirt',
  },
  {
    id: 'pl-4',
    name: 'Essential Hoodie',
    slug: 'essential-hoodie',
    category: 'Hoodies',
    price: 2990,
    badge: 'New',
    swatch: '#17161a',
    shape: 'hoodie',
  },
  {
    id: 'pl-5',
    name: 'Utility Cargo',
    slug: 'utility-cargo',
    category: 'Pants',
    price: 2790,
    badge: 'New',
    swatch: '#cbb79c',
    shape: 'pants',
  },
];

export interface HeroSlide {
  id: string;
  overline: string;
  headingTop: string;
  headingBottom: string;
  subtitle: string;
  productName: string;
  productSlug: string;
  colorName: string;
}

/**
 * Hero campaign slides. In M5 these come from
 * `GET /api/v1/homepage/active-campaign` and drive the 3D scene instead.
 */
export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-1',
    overline: "Men's Fashion",
    headingTop: 'Elevate',
    headingBottom: 'Your Style',
    subtitle: 'Premium everyday wear for modern men.',
    productName: 'Technical Bomber',
    productSlug: 'technical-bomber',
    colorName: 'Black',
  },
  {
    id: 'slide-2',
    overline: 'New Season',
    headingTop: 'Built',
    headingBottom: 'To Last',
    subtitle: 'Considered construction, in fabrics that age well.',
    productName: 'Structured Overshirt',
    productSlug: 'structured-overshirt',
    colorName: 'Sand',
  },
  {
    id: 'slide-3',
    overline: 'Everyday Edit',
    headingTop: 'Quietly',
    headingBottom: 'Confident',
    subtitle: 'Pieces that work as hard as the week does.',
    productName: 'Field Shirt',
    productSlug: 'field-shirt',
    colorName: 'Olive',
  },
  {
    id: 'slide-4',
    overline: 'The Essentials',
    headingTop: 'Nothing',
    headingBottom: 'Wasted',
    subtitle: 'The foundation of a wardrobe you actually wear.',
    productName: 'Heavyweight Crew',
    productSlug: 'heavyweight-crew',
    colorName: 'Ecru',
  },
];

export const HERO_SWATCHES = [
  // Sampled from the reference design.
  { id: 'sand', label: 'Sand', hex: '#d3b194' },
  { id: 'olive', label: 'Olive', hex: '#484629' },
  { id: 'ink', label: 'Ink', hex: '#1d202b' },
  { id: 'black', label: 'Black', hex: '#0a0a0a' },
] as const;

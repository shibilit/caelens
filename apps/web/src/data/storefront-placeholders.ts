/**
 * Hero campaign copy.
 *
 * The catalogue is live data from M3; what remains here is the hero's
 * headline rotation and its colourway swatches. M5 replaces both with
 * scheduled campaigns from `GET /api/v1/homepage/active-campaign`.
 */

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

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-1',
    overline: "Men's Fashion",
    headingTop: 'Elevate',
    headingBottom: 'Your Style',
    subtitle: 'Premium everyday wear for modern men.',
    productName: 'Structured Overshirt',
    productSlug: 'structured-overshirt',
    colorName: 'Sand',
  },
  {
    id: 'slide-2',
    overline: 'New Season',
    headingTop: 'Built',
    headingBottom: 'To Last',
    subtitle: 'Considered construction, in fabrics that age well.',
    productName: 'Field Shirt',
    productSlug: 'field-shirt',
    colorName: 'Olive',
  },
  {
    id: 'slide-3',
    overline: 'Everyday Edit',
    headingTop: 'Quietly',
    headingBottom: 'Confident',
    subtitle: 'Pieces that work as hard as the week does.',
    productName: 'Utility Cargo',
    productSlug: 'utility-cargo',
    colorName: 'Sand',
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

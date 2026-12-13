/**
 * CAELENS brand tokens.
 * The light palette of the storefront and dashboard, mirrored as CSS variables
 * in apps/web/src/app/globals.css. The dark hero keeps its own colours.
 */
export const BRAND_NAME = 'CAELENS' as const;

export const BRAND_COLORS = {
  /** Page, header and footer background. */
  background: '#FFFFFF',
  /** Primary text and the wordmark. */
  text: '#111111',
  /** Secondary text. */
  textMuted: '#65645E',
  /** General dividers. */
  line: '#D9D6CD',
  /** Footer dividers. */
  footerLine: '#DDDDDD',
  /** Summary boxes and product backdrops. */
  surface: '#F5F5F3',
} as const;

export type BrandColorToken = keyof typeof BRAND_COLORS;

/** Business timezone used for campaign rotation and reporting. */
export const BUSINESS_TIMEZONE = 'Asia/Kolkata' as const;

/** Store currency. */
export const CURRENCY = {
  code: 'INR',
  symbol: '₹',
  minorUnitsPerUnit: 100,
} as const;

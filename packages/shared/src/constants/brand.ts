/**
 * CAELENS brand tokens.
 * These are the single source of truth for colours used across the storefront,
 * the admin dashboard and the 3D hero scene themes.
 */
export const BRAND_NAME = 'CAELENS' as const;

export const BRAND_COLORS = {
  /** Main page background. */
  backgroundPrimary: '#171411',
  /** Secondary / elevated dark surface. */
  backgroundSecondary: '#29221D',
  /** Gold accent — CTAs, hero rings, highlights. */
  accentGold: '#DDA66D',
  /** Cream text and surfaces on dark backgrounds. */
  cream: '#F5E9D9',
  /** Light section background (New Arrivals etc.). Sampled from the reference. */
  sectionLight: '#F2E8DF',
  /** Primary text on light backgrounds. */
  textDark: '#171411',
  /** Primary text on dark backgrounds. */
  textLight: '#FFFFFF',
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

import { CURRENCY } from './brand';

/**
 * Money is handled as paise — integer minor units — everywhere in CAELENS.
 *
 * A price is an exact quantity of money and binary floating point cannot hold
 * one: 0.1 + 0.2 is famously not 0.3, and a cart that is a paisa out is a
 * support ticket. Integers are converted to a display string only at the very
 * edge, here.
 */

/** Rupees to paise. Use when reading a human-entered amount. */
export function toPaise(rupees: number): number {
  return Math.round(rupees * CURRENCY.minorUnitsPerUnit);
}

/** Paise to rupees, for display or for a payment gateway that wants units. */
export function toRupees(paise: number): number {
  return paise / CURRENCY.minorUnitsPerUnit;
}

const INR_FORMAT = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: CURRENCY.code,
  maximumFractionDigits: 0,
});

const INR_FORMAT_WITH_PAISE = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: CURRENCY.code,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats paise as "₹2,490".
 *
 * Whole rupees by default, because catalogue prices are set in whole rupees
 * and "₹2,490.00" is noise. Pass `showPaise` where the exact figure matters,
 * such as an order total that includes a part-rupee discount.
 */
export function formatPaise(paise: number, options?: { showPaise?: boolean }): string {
  const formatter = options?.showPaise ? INR_FORMAT_WITH_PAISE : INR_FORMAT;
  return formatter.format(toRupees(paise));
}

/** Percentage off, rounded down so a discount is never overstated. */
export function discountPercent(basePrice: number, compareAtPrice: number): number {
  if (compareAtPrice <= basePrice) return 0;
  return Math.floor(((compareAtPrice - basePrice) / compareAtPrice) * 100);
}

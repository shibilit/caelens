/**
 * Order arithmetic, with nothing injected.
 *
 * Totals are the part of a shop that must be exactly right, so they live in
 * one place with no database, no HTTP and no clock in sight. Everything here
 * is paise — integer minor units — because a price is an exact quantity of
 * money and binary floating point cannot hold one.
 */

export interface PricedLine {
  /** Paise, as the catalogue says right now. Never what a browser sent. */
  unitPricePaise: number;
  quantity: number;
}

export interface DeliveryTerms {
  /** Paise. The zone's standard delivery fee. */
  feePaise: number;
  /** Paise. Subtotals at or above this ship free. Null disables it. */
  freeAbovePaise: number | null;
  /** Paise. Added when paying cash on delivery. */
  codFeePaise: number;
  /** Paise. Added for express delivery. Absent or null where it is not offered. */
  expressExtraPaise?: number | null;
}

export interface OrderTotals {
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  codFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  /** True when the subtotal cleared the zone's free-delivery threshold. */
  freeShippingApplied: boolean;
}

export function lineTotal(line: PricedLine): number {
  return line.unitPricePaise * line.quantity;
}

export function subtotalOf(lines: readonly PricedLine[]): number {
  return lines.reduce((total, line) => total + lineTotal(line), 0);
}

/**
 * The one place an order total is decided.
 *
 * The database holds the same arithmetic as a check constraint, so a total
 * that disagrees with its parts cannot be stored even if this function is
 * ever wrong — see `orders_total_is_sum_of_parts`.
 *
 * Tax is zero at launch: catalogue prices are treated as inclusive until the
 * GST treatment is confirmed. The parameter exists so adding it later is a
 * change here rather than a change to the shape of an order.
 */
export function calculateTotals({
  lines,
  delivery,
  isCashOnDelivery,
  isExpress = false,
  discountPaise = 0,
  taxPaise = 0,
}: {
  lines: readonly PricedLine[];
  delivery: DeliveryTerms;
  isCashOnDelivery: boolean;
  isExpress?: boolean;
  discountPaise?: number;
  taxPaise?: number;
}): OrderTotals {
  const subtotalPaise = subtotalOf(lines);

  // A discount can never exceed what is being discounted, or the order owes
  // the customer money. The database refuses that too.
  const discount = Math.max(0, Math.min(discountPaise, subtotalPaise));

  // The threshold is read against the subtotal before the discount. Using the
  // discounted figure would mean a coupon could silently take delivery away,
  // which is a second discount nobody agreed to.
  const standardIsFree =
    delivery.freeAbovePaise !== null && subtotalPaise >= delivery.freeAbovePaise;

  // An empty basket is not an order, but it must not be quoted a delivery fee
  // either — a shopper landing on an empty checkout should see zero, not ₹49.
  const standardPaise = standardIsFree ? 0 : Math.max(0, delivery.feePaise);
  // Free delivery covers the standard service. Express is still paid for.
  const expressPaise = isExpress ? Math.max(0, delivery.expressExtraPaise ?? 0) : 0;
  const shippingPaise = lines.length === 0 ? 0 : standardPaise + expressPaise;
  const freeShippingApplied = standardIsFree && shippingPaise === 0;

  const codFeePaise = isCashOnDelivery && lines.length > 0 ? Math.max(0, delivery.codFeePaise) : 0;

  const tax = Math.max(0, taxPaise);

  return {
    subtotalPaise,
    discountPaise: discount,
    shippingPaise,
    codFeePaise,
    taxPaise: tax,
    totalPaise: subtotalPaise - discount + shippingPaise + codFeePaise + tax,
    freeShippingApplied,
  };
}

/**
 * Whether an order this size may be paid in cash. Judged on what the goods
 * cost after any discount, so neither delivery nor the cash charge itself can
 * tip an order over the limit.
 */
export function withinCashLimit(
  totals: Pick<OrderTotals, 'subtotalPaise' | 'discountPaise'>,
  codMaxPaise: number | null | undefined,
): boolean {
  return (
    codMaxPaise === null ||
    codMaxPaise === undefined ||
    totals.subtotalPaise - totals.discountPaise <= codMaxPaise
  );
}

/**
 * Formats an order number from a sequence value: `CL-2612-00001`.
 *
 * The month is in it so a number read over the phone places the order in time
 * without a lookup. The sequence is global rather than per-month, so numbers
 * never repeat and the count is not a figure competitors can read off an
 * invoice as "orders this month".
 */
export function formatOrderNumber(sequenceValue: bigint | number, now = new Date()): string {
  const year = String(now.getUTCFullYear()).slice(-2);
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const serial = String(sequenceValue).padStart(5, '0');

  return `CL-${year}${month}-${serial}`;
}

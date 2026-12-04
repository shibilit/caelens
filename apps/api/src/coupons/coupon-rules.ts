/**
 * Coupon arithmetic and eligibility, with nothing injected.
 *
 * Like the order totals, these are the rules a customer is charged by, so
 * they live apart from the database and the clock and are tested on their
 * own. Everything is paise.
 */
import { formatPaise } from '@caelens/shared';

export type CouponKindValue = 'PERCENT' | 'FIXED';

/** What a coupon says, as far as deciding whether it applies goes. */
export interface CouponTerms {
  code: string;
  description: string;
  kind: CouponKindValue;
  percentOff: number | null;
  amountOffPaise: number | null;
  maxDiscountPaise: number | null;
  minSubtotalPaise: number;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
}

export type CouponRejection =
  | 'INVALID'
  | 'NOT_STARTED'
  | 'EXPIRED'
  | 'USED_UP'
  | 'ALREADY_USED'
  | 'BELOW_MINIMUM'
  | 'NOTHING_TO_DISCOUNT';

export type CouponDecision =
  { ok: true; discountPaise: number } | { ok: false; reason: CouponRejection; message: string };

/** What a customer can type: letters, digits, hyphens and underscores. */
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

/**
 * A code as typed, made comparable: trimmed, upper-case, inner spaces
 * removed. Null when what is left cannot be a code, so a lookup is never
 * made with something absurd.
 */
export function normaliseCode(input: string | null | undefined): string | null {
  if (!input) return null;
  const code = input.trim().replace(/\s+/g, '').toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/**
 * Paise off goods worth `subtotalPaise`.
 *
 * A percentage rounds down, so a coupon can never take a fraction of a paisa
 * more than it promised. Never more than the cap, and never more than the
 * goods themselves — a coupon cannot make an order owe the customer money.
 */
export function discountFor(terms: CouponTerms, subtotalPaise: number): number {
  if (subtotalPaise <= 0) return 0;

  let discount =
    terms.kind === 'PERCENT'
      ? Math.floor((subtotalPaise * (terms.percentOff ?? 0)) / 100)
      : (terms.amountOffPaise ?? 0);

  if (terms.kind === 'PERCENT' && terms.maxDiscountPaise !== null) {
    discount = Math.min(discount, terms.maxDiscountPaise);
  }

  return Math.max(0, Math.min(discount, subtotalPaise));
}

/**
 * Whether a coupon applies, and for how much.
 *
 * `timesUsedByCustomer` is left out when nobody is identified yet — the bag
 * page, before an email has been given. The order is checked again with it
 * when it is placed, so leaving it out here can only ever be generous to the
 * quote, never to the charge.
 *
 * The messages are written for the customer. They never reveal more than
 * the customer could find out by trying: an unknown code and a switched-off
 * one read the same.
 */
export function evaluateCoupon(
  terms: CouponTerms | null,
  context: {
    subtotalPaise: number;
    now: Date;
    timesUsed: number;
    timesUsedByCustomer?: number;
  },
): CouponDecision {
  if (!terms || !terms.isActive) {
    return reject('INVALID', "That code isn't valid. Check it and try again.");
  }

  const code = terms.code;

  if (terms.startsAt && context.now < terms.startsAt) {
    return reject('NOT_STARTED', `${code} isn't active yet.`);
  }

  if (terms.endsAt && context.now >= terms.endsAt) {
    return reject('EXPIRED', `${code} has expired.`);
  }

  if (terms.usageLimit !== null && context.timesUsed >= terms.usageLimit) {
    return reject('USED_UP', `${code} has been fully redeemed.`);
  }

  if (
    terms.perCustomerLimit !== null &&
    context.timesUsedByCustomer !== undefined &&
    context.timesUsedByCustomer >= terms.perCustomerLimit
  ) {
    return reject(
      'ALREADY_USED',
      terms.perCustomerLimit === 1
        ? `You've already used ${code}.`
        : `You've already used ${code} the maximum ${terms.perCustomerLimit} times.`,
    );
  }

  if (context.subtotalPaise < terms.minSubtotalPaise) {
    const short = terms.minSubtotalPaise - context.subtotalPaise;
    return reject(
      'BELOW_MINIMUM',
      `${code} needs a bag of at least ${formatPaise(terms.minSubtotalPaise)}. Add ${formatPaise(short)} more to use it.`,
    );
  }

  const discountPaise = discountFor(terms, context.subtotalPaise);

  if (discountPaise <= 0) {
    return reject('NOTHING_TO_DISCOUNT', `${code} doesn't take anything off this bag.`);
  }

  return { ok: true, discountPaise };
}

function reject(reason: CouponRejection, message: string): CouponDecision {
  return { ok: false, reason, message };
}

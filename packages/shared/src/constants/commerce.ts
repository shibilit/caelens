/**
 * Business rules the storefront states and the API enforces.
 *
 * Kept in one place so the policy pages cannot promise one thing while the
 * code does another. Change a number here and both sides move together.
 */

/** Days after delivery during which a return may be requested. */
export const RETURN_WINDOW_DAYS = 7;

/**
 * Minutes an unpaid online order holds its stock before releasing it.
 *
 * Ten is long enough to finish a card or UPI payment, and short enough that
 * somebody who wanders off does not keep the last piece off the shop.
 */
export const PREPAID_HOLD_MINUTES = 10;

/**
 * The longest an unpaid order may keep its stock in total.
 *
 * Starting a payment renews the ten minutes, so a shopper who is midway through
 * their bank's one-time-password page is not cut off. This is the ceiling on
 * that, so renewing cannot be used to keep an item for ever.
 */
export const PREPAID_HOLD_MAX_MINUTES = 30;

/** The most of one variant a single order may contain. */
export const MAX_QUANTITY_PER_LINE = 10;

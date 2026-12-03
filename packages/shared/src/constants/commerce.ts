/**
 * Business rules the storefront states and the API enforces.
 *
 * Kept in one place so the policy pages cannot promise one thing while the
 * code does another. Change a number here and both sides move together.
 */

/** Days after delivery during which a return may be requested. */
export const RETURN_WINDOW_DAYS = 7;

/** Minutes an unpaid online order holds its stock before releasing it. */
export const PREPAID_HOLD_MINUTES = 30;

/** The most of one variant a single order may contain. */
export const MAX_QUANTITY_PER_LINE = 10;

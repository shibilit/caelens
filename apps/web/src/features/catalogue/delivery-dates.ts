/**
 * Turns "2–4 working days" into dates a shopper can plan around.
 *
 * Delivery zones count working days from dispatch, so a date needs to know
 * how long the parcel waits before it leaves. It is an estimate, and said to
 * be one wherever it is shown.
 */

/** Working days between an order and the courier collecting it. */
export const DISPATCH_WORKING_DAYS = 1;

const INDIA = 'Asia/Kolkata';
/** Couriers rest on Sunday. */
const SUNDAY = 0;

/** Noon UTC on today's date in India, so adding days never crosses midnight. */
function todayInIndia(now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: INDIA }).format(now);
  return new Date(`${parts}T12:00:00Z`);
}

export function addWorkingDays(from: Date, days: number): Date {
  const date = new Date(from);
  let left = days;

  while (left > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== SUNDAY) left -= 1;
  }

  return date;
}

const show = (date: Date) =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);

/** "Thu 17 Dec – Sat 19 Dec" for an order placed now. */
export function arrivalBetween(minDays: number, maxDays: number, now = new Date()): string {
  const today = todayInIndia(now);
  const earliest = show(addWorkingDays(today, DISPATCH_WORKING_DAYS + minDays));
  const latest = show(addWorkingDays(today, DISPATCH_WORKING_DAYS + maxDays));

  return earliest === latest ? earliest : `${earliest} – ${latest}`;
}

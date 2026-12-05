import { BUSINESS_TIMEZONE } from '@caelens/shared';

/**
 * The start of the business day and month, as instants.
 *
 * "Today's orders" means today in India, not today in UTC — the two disagree
 * for the five and a half hours after midnight. India keeps one offset all
 * year, so the civil date is read with Intl and pinned to +05:30.
 */
const OFFSET = '+05:30';

function civilDate(instant: Date): { year: string; month: string; day: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);

  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? '01';
  return { year: read('year'), month: read('month'), day: read('day') };
}

export function startOfBusinessDay(now: Date): Date {
  const { year, month, day } = civilDate(now);
  return new Date(`${year}-${month}-${day}T00:00:00${OFFSET}`);
}

export function startOfBusinessMonth(now: Date): Date {
  const { year, month } = civilDate(now);
  return new Date(`${year}-${month}-01T00:00:00${OFFSET}`);
}

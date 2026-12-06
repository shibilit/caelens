/**
 * Dates, written the same way on the server and in the browser.
 *
 * `toLocaleString()` with no locale uses whichever the machine has. The server
 * and a visitor's browser often differ (3/12/2026 against 12/3/2026), which
 * React reports as a hydration failure and which leaves a reader unsure
 * whether that is March or December. Every date here is India's: en-IN, in
 * India time, with the month spelled out.
 */
const LOCALE = 'en-IN';
const TIME_ZONE = 'Asia/Kolkata';

function format(value: string | number | Date, options: Intl.DateTimeFormatOptions): string {
  return new Date(value).toLocaleString(LOCALE, { timeZone: TIME_ZONE, ...options });
}

/** 3 Dec 2026 */
export function formatDate(value: string | number | Date): string {
  return format(value, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** 3 Dec */
export function formatDayMonth(value: string | number | Date): string {
  return format(value, { day: 'numeric', month: 'short' });
}

/** 3 Dec 2026, 4:30 pm */
export function formatDateTime(value: string | number | Date): string {
  return format(value, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** 3 Dec, 4:30 pm */
export function formatDayMonthTime(value: string | number | Date): string {
  return format(value, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

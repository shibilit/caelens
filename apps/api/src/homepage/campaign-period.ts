import { RotationInterval } from '@caelens/database';

/**
 * Rotation periods.
 *
 * The business runs on Asia/Kolkata (PRD §9.3) while every timestamp is
 * stored in UTC. A "day" is therefore a day *there*, not a UTC day — the two
 * differ by five and a half hours, which is the difference between the
 * homepage changing at midnight and changing at half past five in the
 * evening.
 *
 * Intl is used rather than date arithmetic because it knows about offsets,
 * including ones that are not whole hours, without pulling in a date library.
 */

export interface Period {
  /** Unique per period; the database key that makes a selection stick. */
  key: string;
  /** The period's date in the business timezone, for reporting. */
  date: Date;
}

/** The civil date and hour in `timeZone`, at `instant`. */
function civilParts(instant: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(instant);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';

  return {
    year: Number(read('year')),
    month: Number(read('month')),
    day: Number(read('day')),
    // Intl renders midnight as "24" in some engines.
    hour: Number(read('hour')) % 24,
  };
}

/**
 * The period an instant falls in.
 *
 * `intervalCount` groups periods together: 2 with DAY means the homepage
 * changes every other day, and both days share a key so the campaign holds.
 */
export function periodFor(
  instant: Date,
  interval: RotationInterval,
  intervalCount: number,
  timeZone: string,
): Period {
  const { year, month, day, hour } = civilParts(instant, timeZone);
  const count = Math.max(1, intervalCount);

  // Midday UTC, so the stored DATE cannot slip either side of a boundary.
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');

  switch (interval) {
    case RotationInterval.HOUR: {
      const bucket = Math.floor(hour / count) * count;
      return { key: `${year}-${pad(month)}-${pad(day)}T${pad(bucket)}`, date };
    }

    case RotationInterval.WEEK: {
      // Grouped by whole weeks since the epoch, so the boundary is stable
      // and does not drift with the month.
      const days = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
      // The epoch was a Thursday; shift so weeks start on Monday.
      const week = Math.floor((days + 3) / 7 / count);
      return { key: `W${week}x${count}`, date };
    }

    case RotationInterval.DAY:
    default: {
      if (count === 1) return { key: `${year}-${pad(month)}-${pad(day)}`, date };

      const days = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
      return { key: `D${Math.floor(days / count)}x${count}`, date };
    }
  }
}

/** The keys of the `howMany` periods before `instant`, most recent first. */
export function previousPeriodKeys(
  instant: Date,
  interval: RotationInterval,
  intervalCount: number,
  timeZone: string,
  howMany: number,
): string[] {
  if (howMany <= 0) return [];

  const step = millisecondsPer(interval) * Math.max(1, intervalCount);
  const keys: string[] = [];

  for (let index = 1; index <= howMany; index += 1) {
    const earlier = new Date(instant.getTime() - step * index);
    keys.push(periodFor(earlier, interval, intervalCount, timeZone).key);
  }

  return keys;
}

function millisecondsPer(interval: RotationInterval): number {
  switch (interval) {
    case RotationInterval.HOUR:
      return 3_600_000;
    case RotationInterval.WEEK:
      return 604_800_000;
    case RotationInterval.DAY:
    default:
      return 86_400_000;
  }
}

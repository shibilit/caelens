/**
 * The rules for what the strip above the header may say and link to, kept apart
 * from the database so they can be checked on their own.
 */

/** A page on this site, or a secure address. Never a script, never `//host`. */
export const SAFE_LINK = /^(\/([^/\s][^\s]*)?|https:\/\/[^\s]+)$/;

/** How long a message may be. On a phone about 45 letters fit before it is cut. */
export const MAX_MESSAGE = 60;

export type AnnouncementState =
  /** On the shop now. */
  | 'SHOWING'
  /** Inside its dates, but a newer one is on the shop instead. */
  | 'COVERED'
  | 'SCHEDULED'
  | 'ENDED'
  | 'OFF';

interface Timed {
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
}

/** Switched on and inside its dates. */
export function isLive(row: Timed, now: Date): boolean {
  return (
    row.isActive &&
    (row.startsAt === null || row.startsAt <= now) &&
    (row.endsAt === null || row.endsAt > now)
  );
}

/**
 * Where each announcement stands. `newestFirst` must be in that order: the
 * newest live one is shown, and any other live one waits behind it.
 */
export function statesOf<T extends Timed & { id: string }>(
  newestFirst: readonly T[],
  now: Date,
): Map<string, AnnouncementState> {
  const states = new Map<string, AnnouncementState>();
  let showing = false;

  for (const row of newestFirst) {
    if (!row.isActive) states.set(row.id, 'OFF');
    else if (row.startsAt !== null && row.startsAt > now) states.set(row.id, 'SCHEDULED');
    else if (row.endsAt !== null && row.endsAt <= now) states.set(row.id, 'ENDED');
    else if (showing) states.set(row.id, 'COVERED');
    else {
      states.set(row.id, 'SHOWING');
      showing = true;
    }
  }

  return states;
}

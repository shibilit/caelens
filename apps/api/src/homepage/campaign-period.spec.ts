import { RotationInterval } from '@caelens/database';

import { periodFor, previousPeriodKeys } from './campaign-period';

const IST = 'Asia/Kolkata';

describe('campaign periods', () => {
  describe('the business day is an Indian day, not a UTC one', () => {
    it('is already tomorrow in Kolkata at 19:00 UTC', () => {
      // 19:00 UTC on the 2nd is 00:30 on the 3rd in IST (+05:30).
      const before = periodFor(new Date('2026-12-02T18:00:00Z'), RotationInterval.DAY, 1, IST);
      const after = periodFor(new Date('2026-12-02T19:00:00Z'), RotationInterval.DAY, 1, IST);

      expect(before.key).toBe('2026-12-02');
      expect(after.key).toBe('2026-12-03');
    });

    it('holds the same key across a whole Indian day', () => {
      // 18:35 UTC on the 2nd is 00:05 on the 3rd IST; one minute earlier is
      // still the 2nd.
      const start = periodFor(new Date('2026-12-01T18:31:00Z'), RotationInterval.DAY, 1, IST);
      const middle = periodFor(new Date('2026-12-02T06:00:00Z'), RotationInterval.DAY, 1, IST);
      const end = periodFor(new Date('2026-12-02T18:29:00Z'), RotationInterval.DAY, 1, IST);

      expect(start.key).toBe('2026-12-02');
      expect(middle.key).toBe('2026-12-02');
      expect(end.key).toBe('2026-12-02');
    });

    it('would have rolled over at a different moment in UTC', () => {
      const utc = periodFor(new Date('2026-12-02T19:00:00Z'), RotationInterval.DAY, 1, 'UTC');
      const ist = periodFor(new Date('2026-12-02T19:00:00Z'), RotationInterval.DAY, 1, IST);

      expect(utc.key).toBe('2026-12-02');
      expect(ist).not.toEqual(utc);
    });
  });

  describe('interval count groups periods', () => {
    it('gives consecutive days the same key when counting by two', () => {
      const first = periodFor(new Date('2026-12-02T06:00:00Z'), RotationInterval.DAY, 2, IST);
      const second = periodFor(new Date('2026-12-03T06:00:00Z'), RotationInterval.DAY, 2, IST);
      const third = periodFor(new Date('2026-12-04T06:00:00Z'), RotationInterval.DAY, 2, IST);

      // Exactly one boundary across three days.
      const distinct = new Set([first.key, second.key, third.key]);
      expect(distinct.size).toBe(2);
    });

    it('buckets hours', () => {
      const early = periodFor(new Date('2026-12-02T02:00:00Z'), RotationInterval.HOUR, 6, IST);
      const later = periodFor(new Date('2026-12-02T04:00:00Z'), RotationInterval.HOUR, 6, IST);

      // 07:30 and 09:30 IST both fall in the 06:00 bucket.
      expect(early.key).toBe(later.key);
      expect(early.key).toMatch(/T06$/);
    });

    it('keeps a week stable across its days', () => {
      const monday = periodFor(new Date('2026-11-30T06:00:00Z'), RotationInterval.WEEK, 1, IST);
      const friday = periodFor(new Date('2026-12-04T06:00:00Z'), RotationInterval.WEEK, 1, IST);
      const nextMonday = periodFor(new Date('2026-12-07T06:00:00Z'), RotationInterval.WEEK, 1, IST);

      expect(monday.key).toBe(friday.key);
      expect(nextMonday.key).not.toBe(monday.key);
    });
  });

  describe('the active date is stable', () => {
    it('does not slip either side of a boundary', () => {
      const period = periodFor(new Date('2026-12-02T19:00:00Z'), RotationInterval.DAY, 1, IST);

      // Stored at midday UTC so no timezone shifts it onto another date.
      expect(period.date.toISOString()).toBe('2026-12-03T12:00:00.000Z');
    });
  });

  describe('looking back', () => {
    it('returns the previous keys, most recent first, without today', () => {
      const now = new Date('2026-12-07T06:00:00Z');
      const keys = previousPeriodKeys(now, RotationInterval.DAY, 1, IST, 3);

      expect(keys).toEqual(['2026-12-06', '2026-12-05', '2026-12-04']);
      expect(keys).not.toContain('2026-12-07');
    });

    it('returns nothing when the shop does not avoid repeats', () => {
      const keys = previousPeriodKeys(new Date(), RotationInterval.DAY, 1, IST, 0);
      expect(keys).toEqual([]);
    });

    it('steps by the interval count', () => {
      const now = new Date('2026-12-07T06:00:00Z');
      const keys = previousPeriodKeys(now, RotationInterval.DAY, 2, IST, 2);

      expect(new Set(keys).size).toBe(2);
    });
  });
});

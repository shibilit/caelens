import { startOfBusinessDay, startOfBusinessMonth } from './business-calendar';

describe('the business calendar', () => {
  it('starts the day at midnight in India, not in UTC', () => {
    // 20:00 UTC on the 4th is 01:30 on the 5th in India.
    expect(startOfBusinessDay(new Date('2026-12-04T20:00:00Z')).toISOString()).toBe(
      '2026-12-04T18:30:00.000Z',
    );

    // 10:00 UTC on the 4th is 15:30 on the 4th in India.
    expect(startOfBusinessDay(new Date('2026-12-04T10:00:00Z')).toISOString()).toBe(
      '2026-12-03T18:30:00.000Z',
    );
  });

  it('starts the month on the first, in India', () => {
    // 19:00 UTC on 30 November is already 1 December in India.
    expect(startOfBusinessMonth(new Date('2026-11-30T19:00:00Z')).toISOString()).toBe(
      '2026-11-30T18:30:00.000Z',
    );
    expect(startOfBusinessMonth(new Date('2026-12-15T12:00:00Z')).toISOString()).toBe(
      '2026-11-30T18:30:00.000Z',
    );
  });
});

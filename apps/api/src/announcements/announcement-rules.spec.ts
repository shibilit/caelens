import { SAFE_LINK, isLive, statesOf } from './announcement-rules';

const NOW = new Date('2026-12-15T10:00:00Z');
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);

interface Row {
  id: string;
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
}

function row(id: string, over: Partial<Omit<Row, 'id'>> = {}): Row {
  return { id, isActive: true, startsAt: null, endsAt: null, ...over };
}

describe('announcement links', () => {
  it.each(['/', '/shop', '/shop?sort=newest', '/collections/shirts', 'https://caelens.com/offer'])(
    'accepts %s',
    (link) => expect(SAFE_LINK.test(link)).toBe(true),
  );

  it.each([
    'javascript:alert(1)',
    '//evil.example',
    'http://caelens.com',
    'shop',
    '/shop now',
    'https://',
    'data:text/html,hi',
  ])('refuses %s', (link) => expect(SAFE_LINK.test(link)).toBe(false));
});

describe('which announcement shows', () => {
  it('needs it switched on and inside its dates', () => {
    expect(isLive(row('a'), NOW)).toBe(true);
    expect(isLive(row('a', { isActive: false }), NOW)).toBe(false);
    expect(isLive(row('a', { startsAt: hours(1) }), NOW)).toBe(false);
    expect(isLive(row('a', { endsAt: hours(-1) }), NOW)).toBe(false);
    expect(isLive(row('a', { startsAt: hours(-1), endsAt: hours(1) }), NOW)).toBe(true);
  });

  it('ends exactly when it says it ends', () => {
    expect(isLive(row('a', { endsAt: NOW }), NOW)).toBe(false);
  });

  it('shows the newest live one and holds the others behind it', () => {
    const states = statesOf(
      [
        row('newest-but-later', { startsAt: hours(5) }),
        row('newest-live'),
        row('older-live'),
        row('off', { isActive: false }),
        row('old', { endsAt: hours(-2) }),
      ],
      NOW,
    );

    expect(states.get('newest-but-later')).toBe('SCHEDULED');
    expect(states.get('newest-live')).toBe('SHOWING');
    expect(states.get('older-live')).toBe('COVERED');
    expect(states.get('off')).toBe('OFF');
    expect(states.get('old')).toBe('ENDED');
  });
});

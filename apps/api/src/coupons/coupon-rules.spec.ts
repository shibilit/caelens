import { discountFor, evaluateCoupon, normaliseCode, type CouponTerms } from './coupon-rules';

/**
 * The rules a coupon is honoured by. Each case is one a customer would
 * notice: a discount bigger or smaller than promised, or a code refused
 * that should have worked.
 */

const NOW = new Date('2026-12-04T10:00:00Z');

function coupon(overrides: Partial<CouponTerms> = {}): CouponTerms {
  return {
    code: 'WELCOME10',
    description: '10% off',
    kind: 'PERCENT',
    percentOff: 10,
    amountOffPaise: null,
    maxDiscountPaise: null,
    minSubtotalPaise: 0,
    startsAt: null,
    endsAt: null,
    usageLimit: null,
    perCustomerLimit: 1,
    isActive: true,
    ...overrides,
  };
}

const ctx = (subtotalPaise: number, extra: Partial<Parameters<typeof evaluateCoupon>[1]> = {}) => ({
  subtotalPaise,
  now: NOW,
  timesUsed: 0,
  ...extra,
});

describe('coupon codes', () => {
  it('matches however the customer typed it', () => {
    expect(normaliseCode('  welcome10 ')).toBe('WELCOME10');
    expect(normaliseCode('Welcome 10')).toBe('WELCOME10');
    expect(normaliseCode('diwali-25')).toBe('DIWALI-25');
  });

  it('refuses anything that cannot be a code, without looking it up', () => {
    expect(normaliseCode('')).toBeNull();
    expect(normaliseCode(null)).toBeNull();
    expect(normaliseCode('AB')).toBeNull();
    expect(normaliseCode("x' OR 1=1 --")).toBeNull();
    expect(normaliseCode('A'.repeat(33))).toBeNull();
    expect(normaliseCode('-LEADING')).toBeNull();
  });
});

describe('coupon discounts', () => {
  it('takes a percentage of the goods', () => {
    // 10% of ₹2,499 is ₹249.90.
    expect(discountFor(coupon(), 249900)).toBe(24990);
  });

  it('rounds a percentage down, never up', () => {
    // 15% of ₹999.99 is 14999.85 paise; the customer gets 14999.
    expect(discountFor(coupon({ percentOff: 15 }), 99999)).toBe(14999);
  });

  it('caps a percentage at its maximum', () => {
    expect(discountFor(coupon({ percentOff: 20, maxDiscountPaise: 50000 }), 500000)).toBe(50000);
  });

  it('takes a fixed amount off', () => {
    expect(
      discountFor(coupon({ kind: 'FIXED', percentOff: null, amountOffPaise: 20000 }), 249900),
    ).toBe(20000);
  });

  it('never takes off more than the goods are worth', () => {
    expect(
      discountFor(coupon({ kind: 'FIXED', percentOff: null, amountOffPaise: 500000 }), 99900),
    ).toBe(99900);
  });

  it('takes nothing off an empty bag', () => {
    expect(discountFor(coupon(), 0)).toBe(0);
  });
});

describe('coupon eligibility', () => {
  it('applies a live coupon', () => {
    expect(evaluateCoupon(coupon(), ctx(249900))).toEqual({ ok: true, discountPaise: 24990 });
  });

  it('treats an unknown code and a switched-off one the same', () => {
    const unknown = evaluateCoupon(null, ctx(249900));
    const off = evaluateCoupon(coupon({ isActive: false }), ctx(249900));

    expect(unknown).toMatchObject({ ok: false, reason: 'INVALID' });
    expect(off).toEqual(unknown);
  });

  it('respects its dates', () => {
    expect(
      evaluateCoupon(coupon({ startsAt: new Date('2026-12-05T00:00:00Z') }), ctx(249900)),
    ).toMatchObject({ ok: false, reason: 'NOT_STARTED' });

    expect(
      evaluateCoupon(coupon({ endsAt: new Date('2026-12-04T10:00:00Z') }), ctx(249900)),
    ).toMatchObject({ ok: false, reason: 'EXPIRED' });

    expect(
      evaluateCoupon(
        coupon({
          startsAt: new Date('2026-12-01T00:00:00Z'),
          endsAt: new Date('2026-12-31T00:00:00Z'),
        }),
        ctx(249900),
      ),
    ).toMatchObject({ ok: true });
  });

  it('stops at its total limit', () => {
    expect(
      evaluateCoupon(coupon({ usageLimit: 100 }), ctx(249900, { timesUsed: 99 })),
    ).toMatchObject({
      ok: true,
    });
    expect(
      evaluateCoupon(coupon({ usageLimit: 100 }), ctx(249900, { timesUsed: 100 })),
    ).toMatchObject({ ok: false, reason: 'USED_UP' });
  });

  it('stops at the per-customer limit once the customer is known', () => {
    expect(evaluateCoupon(coupon(), ctx(249900, { timesUsedByCustomer: 1 }))).toMatchObject({
      ok: false,
      reason: 'ALREADY_USED',
      message: "You've already used WELCOME10.",
    });

    // Before an email is given there is nobody to count against; the order
    // is checked again when it is placed.
    expect(evaluateCoupon(coupon(), ctx(249900))).toMatchObject({ ok: true });

    // No per-customer limit at all.
    expect(
      evaluateCoupon(coupon({ perCustomerLimit: null }), ctx(249900, { timesUsedByCustomer: 7 })),
    ).toMatchObject({ ok: true });
  });

  it('says how much more to add when the bag is under the minimum', () => {
    const decision = evaluateCoupon(coupon({ minSubtotalPaise: 199900 }), ctx(149900));

    expect(decision).toMatchObject({ ok: false, reason: 'BELOW_MINIMUM' });
    expect(decision.ok ? '' : decision.message).toContain('₹500');
  });

  it('judges the minimum against the goods, including exactly at it', () => {
    expect(evaluateCoupon(coupon({ minSubtotalPaise: 199900 }), ctx(199900))).toMatchObject({
      ok: true,
    });
  });
});

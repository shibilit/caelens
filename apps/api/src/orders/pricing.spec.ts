import { calculateTotals, formatOrderNumber, lineTotal, subtotalOf } from './pricing';

/**
 * The arithmetic a customer is charged by.
 *
 * Every case here is one somebody would notice on their bank statement, which
 * is why these are the most boring and most valuable tests in the project.
 */

const FREE_OVER_2000: Parameters<typeof calculateTotals>[0]['delivery'] = {
  feePaise: 4900,
  freeAbovePaise: 200000,
  codFeePaise: 3900,
};

const FLAT: Parameters<typeof calculateTotals>[0]['delivery'] = {
  feePaise: 9900,
  freeAbovePaise: null,
  codFeePaise: 5900,
};

function line(unitPricePaise: number, quantity: number) {
  return { unitPricePaise, quantity };
}

describe('express delivery', () => {
  const WITH_EXPRESS = { ...FREE_OVER_2000, expressExtraPaise: 7900 };

  it('adds the extra to the standard charge', () => {
    const totals = calculateTotals({
      lines: [line(150000, 1)],
      delivery: WITH_EXPRESS,
      isCashOnDelivery: false,
      isExpress: true,
    });

    expect(totals.shippingPaise).toBe(4900 + 7900);
    expect(totals.totalPaise).toBe(150000 + 4900 + 7900);
  });

  it('is still paid for when standard delivery would be free', () => {
    const totals = calculateTotals({
      lines: [line(250000, 1)],
      delivery: WITH_EXPRESS,
      isCashOnDelivery: false,
      isExpress: true,
    });

    expect(totals.shippingPaise).toBe(7900);
    expect(totals.freeShippingApplied).toBe(false);
  });

  it('costs nothing unless it was asked for', () => {
    const totals = calculateTotals({
      lines: [line(250000, 1)],
      delivery: WITH_EXPRESS,
      isCashOnDelivery: false,
    });

    expect(totals.shippingPaise).toBe(0);
    expect(totals.freeShippingApplied).toBe(true);
  });

  it('charges nothing for an empty bag', () => {
    const totals = calculateTotals({
      lines: [],
      delivery: WITH_EXPRESS,
      isCashOnDelivery: false,
      isExpress: true,
    });

    expect(totals.totalPaise).toBe(0);
  });
});

describe('order arithmetic', () => {
  describe('lines', () => {
    it('multiplies before it adds, so rounding never creeps in', () => {
      // Three at ₹333.33 is ₹999.99, not ₹1000 — the kind of paisa that turns
      // into a support ticket if a total is rebuilt from rounded parts.
      expect(lineTotal(line(33333, 3))).toBe(99999);
      expect(subtotalOf([line(33333, 3), line(1, 1)])).toBe(100000);
    });

    it('an empty bag is worth nothing', () => {
      expect(subtotalOf([])).toBe(0);
    });
  });

  describe('delivery', () => {
    it('charges the zone fee below the free-delivery threshold', () => {
      const totals = calculateTotals({
        lines: [line(150000, 1)],
        delivery: FREE_OVER_2000,
        isCashOnDelivery: false,
      });

      expect(totals.shippingPaise).toBe(4900);
      expect(totals.freeShippingApplied).toBe(false);
      expect(totals.totalPaise).toBe(154900);
    });

    it('is free exactly at the threshold, not only above it', () => {
      const totals = calculateTotals({
        lines: [line(200000, 1)],
        delivery: FREE_OVER_2000,
        isCashOnDelivery: false,
      });

      expect(totals.freeShippingApplied).toBe(true);
      expect(totals.shippingPaise).toBe(0);
      expect(totals.totalPaise).toBe(200000);
    });

    it('never goes free when the zone has no threshold', () => {
      const totals = calculateTotals({
        lines: [line(5_000_000, 1)],
        delivery: FLAT,
        isCashOnDelivery: false,
      });

      expect(totals.shippingPaise).toBe(9900);
    });

    it('quotes nothing for an empty bag', () => {
      const totals = calculateTotals({
        lines: [],
        delivery: FLAT,
        isCashOnDelivery: true,
      });

      // A shopper who lands on checkout with nothing in the bag should not be
      // shown a delivery charge for the privilege.
      expect(totals.shippingPaise).toBe(0);
      expect(totals.codFeePaise).toBe(0);
      expect(totals.totalPaise).toBe(0);
    });
  });

  describe('cash on delivery', () => {
    it('adds the handling fee', () => {
      const totals = calculateTotals({
        lines: [line(100000, 1)],
        delivery: FREE_OVER_2000,
        isCashOnDelivery: true,
      });

      expect(totals.codFeePaise).toBe(3900);
      expect(totals.totalPaise).toBe(100000 + 4900 + 3900);
    });

    it('adds nothing when paying online', () => {
      const totals = calculateTotals({
        lines: [line(100000, 1)],
        delivery: FREE_OVER_2000,
        isCashOnDelivery: false,
      });

      expect(totals.codFeePaise).toBe(0);
    });

    it('is charged even when delivery itself is free', () => {
      const totals = calculateTotals({
        lines: [line(300000, 1)],
        delivery: FREE_OVER_2000,
        isCashOnDelivery: true,
      });

      // The two are different costs: free delivery is a promotion, the COD
      // fee is what collecting cash costs.
      expect(totals.shippingPaise).toBe(0);
      expect(totals.codFeePaise).toBe(3900);
      expect(totals.totalPaise).toBe(303900);
    });
  });

  describe('discounts', () => {
    it('never exceeds what is being discounted', () => {
      const totals = calculateTotals({
        lines: [line(100000, 1)],
        delivery: FLAT,
        isCashOnDelivery: false,
        discountPaise: 500000,
      });

      // Otherwise the order owes the customer money.
      expect(totals.discountPaise).toBe(100000);
      expect(totals.totalPaise).toBe(9900);
    });

    it('is never negative', () => {
      const totals = calculateTotals({
        lines: [line(100000, 1)],
        delivery: FLAT,
        isCashOnDelivery: false,
        discountPaise: -5000,
      });

      expect(totals.discountPaise).toBe(0);
    });

    it('does not take delivery away as a side effect', () => {
      const totals = calculateTotals({
        lines: [line(210000, 1)],
        delivery: FREE_OVER_2000,
        isCashOnDelivery: false,
        // Enough to drop the discounted figure below the threshold.
        discountPaise: 50000,
      });

      // The threshold is read against the subtotal, so a coupon cannot
      // silently become a second discount by removing free delivery — or, the
      // other way round, start charging for delivery the shopper was promised.
      expect(totals.freeShippingApplied).toBe(true);
      expect(totals.shippingPaise).toBe(0);
      expect(totals.totalPaise).toBe(160000);
    });
  });

  describe('the total', () => {
    it('is exactly the sum of its parts', () => {
      const totals = calculateTotals({
        lines: [line(129900, 2), line(49900, 1)],
        delivery: FLAT,
        isCashOnDelivery: true,
        discountPaise: 10000,
        taxPaise: 1234,
      });

      expect(totals.subtotalPaise).toBe(309700);
      expect(totals.totalPaise).toBe(
        totals.subtotalPaise -
          totals.discountPaise +
          totals.shippingPaise +
          totals.codFeePaise +
          totals.taxPaise,
      );
      // The same invariant the database enforces as a check constraint.
      expect(totals.totalPaise).toBe(309700 - 10000 + 9900 + 5900 + 1234);
    });

    it('is an integer, always', () => {
      const totals = calculateTotals({
        lines: [line(33333, 7)],
        delivery: FLAT,
        isCashOnDelivery: true,
        discountPaise: 7777,
      });

      expect(Number.isInteger(totals.totalPaise)).toBe(true);
    });
  });

  describe('order numbers', () => {
    it('carries the month and a padded serial', () => {
      expect(formatOrderNumber(1, new Date('2026-12-02T00:00:00Z'))).toBe('CL-2612-00001');
      expect(formatOrderNumber(42, new Date('2026-01-15T00:00:00Z'))).toBe('CL-2601-00042');
    });

    it('does not truncate once the serial outgrows its padding', () => {
      // Five digits is padding, not a limit — order 100,001 must still have a
      // number, and it must still be unique.
      expect(formatOrderNumber(100001, new Date('2027-03-01T00:00:00Z'))).toBe('CL-2703-100001');
    });

    it('takes a bigint, which is what the sequence returns', () => {
      expect(formatOrderNumber(7n, new Date('2026-12-02T00:00:00Z'))).toBe('CL-2612-00007');
    });
  });
});

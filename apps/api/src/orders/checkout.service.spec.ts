import { PaymentMethod } from '@caelens/database';

import { CheckoutService } from './checkout.service';
import type { ReservationsService } from './reservations.service';
import type { DeliveryQuote, ShippingService } from '../shipping/shipping.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { CouponsService } from '../coupons/coupons.service';

/**
 * What the server agrees to sell, against what the browser asked for.
 *
 * The property under test throughout is that the catalogue wins: the request
 * decides *which* variants and *at most* how many, and nothing else.
 */

const ZONE: DeliveryQuote = {
  serviceable: true,
  zoneId: 'zone-1',
  zoneName: 'Bangalore and Karnataka',
  feePaise: 4900,
  freeAbovePaise: 200000,
  codAvailable: true,
  codFeePaise: 3900,
  codMaxPaise: null,
  minDays: 2,
  maxDays: 4,
  express: null,
};

function variantRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'variant-1',
    productId: 'product-1',
    sku: 'CAE-TST-BLA-M',
    size: 'M',
    colorId: 'color-1',
    price: null,
    isActive: true,
    color: { name: 'Black', hexCode: '#0a0a0a' },
    product: {
      name: 'Test Overshirt',
      slug: 'test-overshirt',
      status: 'PUBLISHED',
      basePrice: 299000,
      images: [{ url: '/uploads/shot.webp', colorId: 'color-1' }],
    },
    ...overrides,
  };
}

function buildService({
  variants = [variantRow()],
  available = 5,
  zone = ZONE,
}: {
  variants?: Array<ReturnType<typeof variantRow>>;
  available?: number | Record<string, number>;
  zone?: DeliveryQuote | null;
} = {}) {
  const prisma = {
    productVariant: { findMany: jest.fn().mockResolvedValue(variants) },
  } as unknown as PrismaService;

  const shipping = {
    quote: jest.fn().mockResolvedValue(zone),
  } as unknown as ShippingService;

  const reservations = {
    availability: jest.fn().mockImplementation((ids: string[]) => {
      const map = new Map();
      for (const id of ids) {
        const quantity = typeof available === 'number' ? available : (available[id] ?? 0);
        map.set(id, {
          variantId: id,
          stockQuantity: quantity,
          heldQuantity: 0,
          availableQuantity: quantity,
        });
      }
      return Promise.resolve(map);
    }),
  } as unknown as ReservationsService;

  // The coupon service's own rules are tested in coupon-rules.spec.ts. Here
  // it stands in for "a valid code worth 10% of whatever subtotal it is given",
  // so the test can see which subtotal the checkout handed it.
  const coupons = {
    preview: jest.fn().mockImplementation((code: string, subtotalPaise: number) =>
      Promise.resolve({
        code: code.toUpperCase(),
        applied: true,
        description: '10% off',
        discountPaise: Math.floor(subtotalPaise / 10),
        message: null,
      }),
    ),
  } as unknown as CouponsService;

  return new CheckoutService(prisma, shipping, reservations, coupons);
}

describe('CheckoutService', () => {
  describe('prices come from the catalogue', () => {
    it('ignores a price the client sent and charges its own', async () => {
      const service = buildService();

      const quote = await service.quote([
        { variantId: 'variant-1', quantity: 1, displayedUnitPricePaise: 1 },
      ]);

      expect(quote.lines[0]!.unitPricePaise).toBe(299000);
      expect(quote.totals.subtotalPaise).toBe(299000);
    });

    it('tells the customer when the price moved, without charging the old one', async () => {
      const service = buildService();

      const quote = await service.quote([
        { variantId: 'variant-1', quantity: 1, displayedUnitPricePaise: 199000 },
      ]);

      expect(quote.adjustments).toEqual([
        expect.objectContaining({ kind: 'PRICE_CHANGED', variantId: 'variant-1' }),
      ]);
      expect(quote.lines[0]!.unitPricePaise).toBe(299000);
    });

    it('uses the variant price when it overrides the product', async () => {
      const service = buildService({ variants: [variantRow({ price: 349000 })] });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 2 }]);

      expect(quote.lines[0]!.unitPricePaise).toBe(349000);
      expect(quote.lines[0]!.lineTotalPaise).toBe(698000);
    });
  });

  describe('what cannot be sold', () => {
    it('drops a variant that no longer exists', async () => {
      const service = buildService({ variants: [] });

      const quote = await service.quote([{ variantId: 'ghost', quantity: 1 }]);

      expect(quote.lines).toHaveLength(0);
      expect(quote.adjustments[0]!.kind).toBe('UNAVAILABLE');
      expect(quote.canPlaceOrder).toBe(false);
    });

    it('drops a deactivated variant', async () => {
      const service = buildService({ variants: [variantRow({ isActive: false })] });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }]);

      expect(quote.lines).toHaveLength(0);
      expect(quote.adjustments[0]!.kind).toBe('UNAVAILABLE');
    });

    it('drops a variant whose product has been unpublished', async () => {
      const service = buildService({
        variants: [variantRow({ product: { ...variantRow().product, status: 'DRAFT' } })],
      });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }]);

      expect(quote.lines).toHaveLength(0);
    });

    it('drops a variant with nothing left', async () => {
      const service = buildService({ available: 0 });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }]);

      expect(quote.lines).toHaveLength(0);
      expect(quote.adjustments[0]!.kind).toBe('OUT_OF_STOCK');
    });

    it('reduces a quantity to what is actually available', async () => {
      const service = buildService({ available: 2 });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 5 }]);

      expect(quote.lines[0]!.quantity).toBe(2);
      expect(quote.adjustments[0]!.kind).toBe('QUANTITY_REDUCED');
      expect(quote.totals.subtotalPaise).toBe(598000);
    });

    it('counts a variant sent twice as one line, not two', async () => {
      const service = buildService({ available: 10 });

      const quote = await service.quote([
        { variantId: 'variant-1', quantity: 6 },
        { variantId: 'variant-1', quantity: 6 },
      ]);

      // Otherwise two lines of six each pass the per-line cap and together
      // break it.
      expect(quote.lines).toHaveLength(1);
      expect(quote.lines[0]!.quantity).toBe(10);
      expect(quote.adjustments[0]!.kind).toBe('QUANTITY_REDUCED');
    });
  });

  describe('delivery', () => {
    it('is not quoted before a PIN code is given', async () => {
      const service = buildService();

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }]);

      expect(quote.delivery).toBeNull();
      expect(quote.totals.shippingPaise).toBe(0);
      // The shopper can still get this far — they just have not said where to.
      expect(quote.canPlaceOrder).toBe(true);
    });

    it('charges the zone once a PIN code is given', async () => {
      const service = buildService();

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }], {
        postalCode: '560025',
      });

      expect(quote.totals.shippingPaise).toBe(0); // ₹2,990 clears the ₹2,000 threshold
      expect(quote.delivery?.zoneName).toBe('Bangalore and Karnataka');
    });

    it('refuses to let an order be placed to a PIN code nobody serves', async () => {
      const service = buildService({
        zone: { ...ZONE, serviceable: false, zoneId: null, zoneName: null },
      });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }], {
        postalCode: '560025',
      });

      expect(quote.canPlaceOrder).toBe(false);
    });

    it('does not charge a COD fee where COD is not offered', async () => {
      const service = buildService({ zone: { ...ZONE, codAvailable: false } });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }], {
        postalCode: '560025',
        paymentMethod: PaymentMethod.COD,
      });

      // Choosing an option the zone does not offer must not cost anything.
      expect(quote.totals.codFeePaise).toBe(0);
    });

    it('charges a COD fee where it is', async () => {
      const service = buildService();

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }], {
        postalCode: '560025',
        paymentMethod: PaymentMethod.COD,
      });

      expect(quote.totals.codFeePaise).toBe(3900);
    });
  });

  describe('the photograph on each line', () => {
    it('prefers a shot of the colourway chosen', async () => {
      const service = buildService({
        variants: [
          variantRow({
            colorId: 'color-2',
            product: {
              ...variantRow().product,
              images: [
                { url: '/uploads/black.webp', colorId: 'color-1' },
                { url: '/uploads/sand.webp', colorId: 'color-2' },
              ],
            },
          }),
        ],
      });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }]);

      expect(quote.lines[0]!.imageUrl).toBe('/uploads/sand.webp');
    });

    it('falls back to any shot rather than none', async () => {
      const service = buildService({
        variants: [
          variantRow({
            colorId: 'color-9',
            product: {
              ...variantRow().product,
              images: [{ url: '/uploads/black.webp', colorId: 'color-1' }],
            },
          }),
        ],
      });

      const quote = await service.quote([{ variantId: 'variant-1', quantity: 1 }]);

      expect(quote.lines[0]!.imageUrl).toBe('/uploads/black.webp');
    });
  });
  describe('coupons', () => {
    it('discounts the catalogue subtotal, not anything the client sent', async () => {
      const service = buildService();

      const quote = await service.quote(
        [{ variantId: 'variant-1', quantity: 1, displayedUnitPricePaise: 1 }],
        { couponCode: 'welcome10' },
      );

      // 10% of the catalogue's ₹2,990, not of the ₹0.01 the client claimed.
      expect(quote.coupon).toMatchObject({
        code: 'WELCOME10',
        applied: true,
        discountPaise: 29900,
      });
      expect(quote.totals.discountPaise).toBe(29900);
      expect(quote.totals.totalPaise).toBe(299000 - 29900 + quote.totals.shippingPaise);
    });

    it('quotes no coupon when none was sent, or only spaces', async () => {
      const service = buildService();

      expect((await service.quote([{ variantId: 'variant-1', quantity: 1 }])).coupon).toBeNull();
      expect(
        (await service.quote([{ variantId: 'variant-1', quantity: 1 }], { couponCode: '   ' }))
          .coupon,
      ).toBeNull();
    });
  });

  describe('delivery speed', () => {
    const BAG = [{ variantId: 'variant-1', quantity: 1 }];
    const OFFERS_EXPRESS = { ...ZONE, express: { extraPaise: 7900, minDays: 1, maxDays: 2 } };

    it('prices both speeds and charges the one asked for', async () => {
      const service = buildService({ zone: OFFERS_EXPRESS });

      const quote = await service.quote(BAG, {
        postalCode: '560001',
        deliverySpeed: 'EXPRESS',
      });

      // The bag is over the free threshold, so only the extra is left to pay.
      expect(quote.delivery!.standard.paise).toBe(0);
      expect(quote.delivery!.express!.paise).toBe(7900);
      expect(quote.delivery!.speed).toBe('EXPRESS');
      expect(quote.delivery!.minDays).toBe(1);
      expect(quote.totals.shippingPaise).toBe(7900);
    });

    it('quotes standard where express is not offered', async () => {
      const service = buildService();

      const quote = await service.quote(BAG, {
        postalCode: '560001',
        deliverySpeed: 'EXPRESS',
      });

      expect(quote.delivery!.express).toBeNull();
      expect(quote.delivery!.speed).toBe('STANDARD');
      expect(quote.totals.shippingPaise).toBe(0);
    });
  });

  describe('cash on delivery', () => {
    const BAG = [{ variantId: 'variant-1', quantity: 1 }];

    it('says what paying in cash adds, even while online is selected', async () => {
      const quote = await buildService().quote(BAG, { postalCode: '560001' });

      expect(quote.delivery!.codFeePaise).toBe(3900);
      expect(quote.totals.codFeePaise).toBe(0);
    });

    it('is withdrawn, and not charged for, above the limit', async () => {
      const service = buildService({ zone: { ...ZONE, codMaxPaise: 100000 } });

      const quote = await service.quote(BAG, { postalCode: '560001', paymentMethod: 'COD' });

      expect(quote.delivery!.codAvailable).toBe(false);
      expect(quote.delivery!.codMaxPaise).toBe(100000);
      expect(quote.totals.codFeePaise).toBe(0);
    });
  });
});

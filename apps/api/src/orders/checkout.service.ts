import { Injectable } from '@nestjs/common';
import { DeliverySpeed, PaymentMethod, ProductStatus } from '@caelens/database';

import { CouponsService } from '../coupons/coupons.service';
import { PrismaService } from '../prisma/prisma.service';
import { ShippingService, type DeliveryQuote } from '../shipping/shipping.service';
import type {
  CartLineDto,
  CheckoutQuoteDto,
  DeliveryEstimateDto,
  QuoteAdjustmentDto,
  QuoteLineDto,
} from './dto/order.dto';
import { calculateTotals, subtotalOf, withinCashLimit, type DeliveryTerms } from './pricing';
import { ReservationsService } from './reservations.service';

/** Delivery terms when no PIN code has been given yet. */
const UNQUOTED: DeliveryTerms = { feePaise: 0, freeAbovePaise: null, codFeePaise: 0 };

export interface PricedCart {
  lines: QuoteLineDto[];
  adjustments: QuoteAdjustmentDto[];
  delivery: DeliveryQuote | null;
}

/** Both speeds priced for this bag, and which of them the totals are for. */
function describeDelivery(
  delivery: DeliveryQuote,
  lines: QuoteLineDto[],
  terms: DeliveryTerms,
  isExpress: boolean,
  cashAllowed: boolean,
): DeliveryEstimateDto {
  const charge = (express: boolean) =>
    calculateTotals({ lines, delivery: terms, isCashOnDelivery: false, isExpress: express })
      .shippingPaise;

  const standard = { paise: charge(false), minDays: delivery.minDays, maxDays: delivery.maxDays };
  const express = delivery.express
    ? { paise: charge(true), minDays: delivery.express.minDays, maxDays: delivery.express.maxDays }
    : null;
  const chosen = isExpress && express ? express : standard;

  return {
    serviceable: delivery.serviceable,
    zoneName: delivery.zoneName,
    minDays: chosen.minDays,
    maxDays: chosen.maxDays,
    codAvailable: cashAllowed,
    codFeePaise: delivery.codAvailable ? delivery.codFeePaise : 0,
    codMaxPaise: delivery.codAvailable ? (delivery.codMaxPaise ?? null) : null,
    speed: chosen === express ? DeliverySpeed.EXPRESS : DeliverySpeed.STANDARD,
    standard,
    express,
  };
}

/**
 * Turns what a browser sent into what CAELENS will actually sell.
 *
 * The browser sends variant ids and quantities and nothing else. Every price,
 * name, size and colour comes from the catalogue as it stands right now, and
 * every quantity is capped by what is genuinely available (PRD §4.5, §7.3).
 *
 * Where the answer differs from what the shopper had, the difference is
 * reported rather than applied silently: finding out at the bank that the
 * price went up is how a shop loses a customer, and quietly charging the old
 * price is how it loses money.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shipping: ShippingService,
    private readonly reservations: ReservationsService,
    private readonly coupons: CouponsService,
  ) {}

  /** The whole checkout answer: lines, what changed, delivery and totals. */
  async quote(
    items: readonly CartLineDto[],
    options: {
      postalCode?: string;
      paymentMethod?: PaymentMethod;
      couponCode?: string;
      deliverySpeed?: DeliverySpeed;
    } = {},
  ): Promise<CheckoutQuoteDto> {
    const priced = await this.price(items, options.postalCode);
    const isCashOnDelivery = options.paymentMethod === PaymentMethod.COD;

    // Judged against the goods as priced just now, not anything the browser
    // said they cost. A blank code is no code.
    const couponCode = options.couponCode?.trim();
    const coupon = couponCode
      ? await this.coupons.preview(couponCode, subtotalOf(priced.lines))
      : null;

    const delivery = priced.delivery;
    const terms: DeliveryTerms = delivery?.serviceable
      ? {
          feePaise: delivery.feePaise,
          freeAbovePaise: delivery.freeAbovePaise,
          codFeePaise: delivery.codFeePaise,
          expressExtraPaise: delivery.express?.extraPaise ?? null,
        }
      : UNQUOTED;

    // Asked for where it is not offered, it is quoted as standard.
    const isExpress = options.deliverySpeed === DeliverySpeed.EXPRESS && Boolean(delivery?.express);

    const discountPaise = coupon?.applied ? coupon.discountPaise : 0;
    const cashAllowed =
      (delivery?.codAvailable ?? false) &&
      withinCashLimit(
        { subtotalPaise: subtotalOf(priced.lines), discountPaise },
        delivery?.codMaxPaise,
      );

    const totals = calculateTotals({
      lines: priced.lines,
      delivery: terms,
      // An order that cannot be paid in cash must not be charged for choosing to.
      isCashOnDelivery: isCashOnDelivery && cashAllowed,
      isExpress,
      discountPaise,
    });

    return {
      lines: priced.lines,
      adjustments: priced.adjustments,
      totals,
      delivery: delivery
        ? describeDelivery(delivery, priced.lines, terms, isExpress, cashAllowed)
        : null,
      coupon,
      canPlaceOrder:
        priced.lines.length > 0 && (options.postalCode ? Boolean(delivery?.serviceable) : true),
    };
  }

  /**
   * Prices the cart against the catalogue.
   *
   * Shared by the quote the shopper reads and the order that gets placed, so
   * the figure they agreed to and the figure they are charged come from one
   * piece of code rather than two that have to be kept in step.
   */
  async price(items: readonly CartLineDto[], postalCode?: string): Promise<PricedCart> {
    const wanted = this.collapse(items);
    const variantIds = [...wanted.keys()];

    const [variants, availability, delivery] = await Promise.all([
      variantIds.length > 0
        ? this.prisma.productVariant.findMany({
            where: { id: { in: variantIds } },
            include: {
              color: true,
              product: {
                include: {
                  images: {
                    where: { isPrimary: true },
                    take: 1,
                    select: { url: true, colorId: true },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.reservations.availability(variantIds),
      postalCode ? this.shipping.quote(postalCode) : Promise.resolve(null),
    ]);

    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    const lines: QuoteLineDto[] = [];
    const adjustments: QuoteAdjustmentDto[] = [];

    // Iterating the request's order, not the database's, so the checkout
    // lists items the way the shopper put them in the bag.
    for (const [variantId, request] of wanted) {
      const variant = byId.get(variantId);

      if (!variant || !variant.isActive || variant.product.status !== ProductStatus.PUBLISHED) {
        adjustments.push({
          variantId,
          kind: 'UNAVAILABLE',
          message: variant
            ? `${variant.product.name} (${variant.size}) is no longer on sale and has been removed.`
            : 'An item in your bag is no longer available and has been removed.',
        });
        continue;
      }

      const name = variant.product.name;
      const available = availability.get(variantId)?.availableQuantity ?? 0;

      if (available <= 0) {
        adjustments.push({
          variantId,
          kind: 'OUT_OF_STOCK',
          message: `${name} in ${variant.color.name}, size ${variant.size} has sold out and has been removed.`,
        });
        continue;
      }

      const quantity = Math.min(request.quantity, available);

      if (quantity < request.quantity) {
        adjustments.push({
          variantId,
          kind: 'QUANTITY_REDUCED',
          message: `Only ${quantity} left of ${name} in size ${variant.size}; your bag has been reduced to that.`,
        });
      }

      // A variant price of null means it sells at the product's base price.
      const unitPricePaise = variant.price ?? variant.product.basePrice;

      // The only thing a client-sent price is ever used for: telling the
      // customer it moved. `unitPricePaise` above is always the catalogue's.
      if (request.displayedPaise !== undefined && request.displayedPaise !== unitPricePaise) {
        adjustments.push({
          variantId,
          kind: 'PRICE_CHANGED',
          message:
            request.displayedPaise < unitPricePaise
              ? `The price of ${name} has gone up since you added it.`
              : `${name} is cheaper than when you added it.`,
        });
      }

      // Prefer a photograph of the colourway the shopper chose.
      const image =
        variant.product.images.find((shot) => shot.colorId === variant.colorId) ??
        variant.product.images[0];

      lines.push({
        variantId,
        productId: variant.productId,
        productName: name,
        productSlug: variant.product.slug,
        sku: variant.sku,
        size: variant.size,
        colorName: variant.color.name,
        colorHex: variant.color.hexCode,
        imageUrl: image?.url ?? null,
        unitPricePaise,
        quantity,
        lineTotalPaise: unitPricePaise * quantity,
        availableQuantity: available,
      });
    }

    return { lines, adjustments, delivery };
  }

  /**
   * Folds a request down to one entry per variant.
   *
   * A client that sends the same variant twice means one line of the combined
   * quantity, not two lines that each pass the per-line cap and together
   * exceed it.
   */
  private collapse(
    items: readonly CartLineDto[],
  ): Map<string, { quantity: number; displayedPaise?: number }> {
    const wanted = new Map<string, { quantity: number; displayedPaise?: number }>();

    for (const item of items) {
      const existing = wanted.get(item.variantId);

      if (existing) {
        existing.quantity += item.quantity;
      } else {
        wanted.set(item.variantId, {
          quantity: item.quantity,
          displayedPaise: item.displayedUnitPricePaise,
        });
      }
    }

    return wanted;
  }
}

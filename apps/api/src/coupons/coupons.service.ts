import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CouponKind,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  type Coupon,
} from '@caelens/database';
import { PREPAID_HOLD_MAX_MINUTES } from '@caelens/shared';

import { AuditService } from '../audit/audit.service';
import type { TxClient } from '../orders/tx';
import { PrismaService } from '../prisma/prisma.service';
import { evaluateCoupon, normaliseCode, type CouponTerms } from './coupon-rules';
import type {
  CouponDto,
  CouponQuoteDto,
  CouponState,
  FeaturedCouponDto,
  UpsertCouponDto,
} from './dto/coupon.dto';

interface ActorContext {
  actorId: string;
  ipAddress: string | null;
}

/** Who is using a coupon: the account when signed in, and always the order's email. */
export interface CouponCustomer {
  userId: string | null;
  email: string;
}

/** A coupon accepted for an order being placed. */
export interface ReservedCoupon {
  couponId: string;
  code: string;
  discountPaise: number;
}

type Client = PrismaService | TxClient;

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The orders whose coupon use counts towards the limits.
   *
   * Not cancelled, and either cash on delivery, or paid (or refunded — the
   * customer still had the discount), or a prepaid order still inside its
   * payment window. An online order abandoned at the payment step stops
   * counting when its stock hold lapses, so a shopper who closed the tab can
   * use the coupon again, and a single-use coupon is not burnt by a failed
   * card. Evaluated on read, like the stock holds: nothing has to be running
   * for a lapsed use to stop counting.
   */
  static countingOrders(now: Date): Prisma.OrderWhereInput {
    const holdStart = new Date(now.getTime() - PREPAID_HOLD_MAX_MINUTES * 60_000);

    return {
      status: { not: OrderStatus.CANCELLED },
      OR: [
        { paymentMethod: PaymentMethod.COD },
        { paymentStatus: { notIn: [PaymentStatus.PENDING, PaymentStatus.FAILED] } },
        { placedAt: { gt: holdStart } },
      ],
    };
  }

  // -------------------------------------------------------------------------
  // At the bag and checkout
  // -------------------------------------------------------------------------

  /**
   * What a code would do for a bag, for the quote.
   *
   * Reads only. Nobody is identified on the bag page, so the per-customer
   * limit is not judged here; it is when the order is placed.
   */
  async preview(rawCode: string, subtotalPaise: number, now = new Date()): Promise<CouponQuoteDto> {
    const code = normaliseCode(rawCode);
    const shown = code ?? rawCode.trim().slice(0, 32).toUpperCase();
    const coupon = code ? await this.prisma.coupon.findUnique({ where: { code } }) : null;

    const timesUsed = coupon ? await this.countUses(this.prisma, coupon.id, now) : 0;
    const decision = evaluateCoupon(coupon && termsOf(coupon), { subtotalPaise, now, timesUsed });

    return decision.ok
      ? {
          code: coupon!.code,
          applied: true,
          description: coupon!.description,
          discountPaise: decision.discountPaise,
          message: null,
        }
      : {
          code: shown,
          applied: false,
          description: null,
          discountPaise: 0,
          message: decision.message,
        };
  }

  /**
   * Accepts a coupon for an order being placed, or refuses it.
   *
   * Must run inside the placement transaction. The coupon row is locked
   * first, so two checkouts racing for the last use of a limited coupon
   * queue here and the second sees the first one's redemption.
   */
  async reserve(
    tx: TxClient,
    rawCode: string,
    subtotalPaise: number,
    customer: CouponCustomer,
    now = new Date(),
  ): Promise<ReservedCoupon> {
    const code = normaliseCode(rawCode);
    if (!code) throw new BadRequestException("That code isn't valid. Check it and try again.");

    await tx.$queryRaw`SELECT id FROM coupons WHERE code = ${code} FOR UPDATE`;
    const coupon = await tx.coupon.findUnique({ where: { code } });

    const [timesUsed, timesUsedByCustomer] = coupon
      ? await Promise.all([
          this.countUses(tx, coupon.id, now),
          this.countUses(tx, coupon.id, now, customer),
        ])
      : [0, 0];

    const decision = evaluateCoupon(coupon && termsOf(coupon), {
      subtotalPaise,
      now,
      timesUsed,
      timesUsedByCustomer,
    });

    if (!decision.ok) throw new BadRequestException(decision.message);

    return { couponId: coupon!.id, code: coupon!.code, discountPaise: decision.discountPaise };
  }

  /** Records the use, in the same transaction as the order it belongs to. */
  async recordRedemption(
    tx: TxClient,
    reserved: ReservedCoupon,
    orderId: string,
    customer: CouponCustomer,
  ): Promise<void> {
    await tx.couponRedemption.create({
      data: {
        couponId: reserved.couponId,
        orderId,
        userId: customer.userId,
        email: customer.email,
        discountPaise: reserved.discountPaise,
      },
    });
  }

  private countUses(
    client: Client,
    couponId: string,
    now: Date,
    customer?: CouponCustomer,
  ): Promise<number> {
    return client.couponRedemption.count({
      where: {
        couponId,
        order: CouponsService.countingOrders(now),
        // The same person as a guest and signed in is still the same person.
        ...(customer
          ? {
              OR: [
                { email: customer.email },
                ...(customer.userId ? [{ userId: customer.userId }] : []),
              ],
            }
          : {}),
      },
    });
  }

  // -------------------------------------------------------------------------
  // The homepage
  // -------------------------------------------------------------------------

  /**
   * The coupon chosen for the homepage banner, if it would be accepted at
   * checkout right now: switched on, started, not ended and not used up. A
   * banner for a code the bag then refuses would be worse than no banner.
   */
  async featured(now = new Date()): Promise<FeaturedCouponDto | null> {
    const coupon = await this.prisma.coupon.findFirst({ where: { featuredOnHomepage: true } });
    if (!coupon) return null;

    const timesUsed = await this.countUses(this.prisma, coupon.id, now);
    if (stateOf(coupon, timesUsed, now) !== 'LIVE') return null;

    return {
      code: coupon.code,
      description: coupon.description,
      endsAt: coupon.endsAt?.toISOString() ?? null,
      minSubtotalPaise: coupon.minSubtotalPaise,
    };
  }

  // -------------------------------------------------------------------------
  // The dashboard
  // -------------------------------------------------------------------------

  async list(now = new Date()): Promise<CouponDto[]> {
    const coupons = await this.prisma.coupon.findMany({
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { redemptions: true } } },
    });
    if (coupons.length === 0) return [];

    const usage = await this.prisma.couponRedemption.groupBy({
      by: ['couponId'],
      where: {
        couponId: { in: coupons.map((coupon) => coupon.id) },
        order: CouponsService.countingOrders(now),
      },
      _count: { _all: true },
      _sum: { discountPaise: true },
    });

    const byCoupon = new Map(usage.map((row) => [row.couponId, row]));

    return coupons.map((coupon) => {
      const row = byCoupon.get(coupon.id);
      return toCouponDto(coupon, {
        timesUsed: row?._count._all ?? 0,
        totalDiscountPaise: row?._sum.discountPaise ?? 0,
        everUsed: coupon._count.redemptions > 0,
        now,
      });
    });
  }

  async create(dto: UpsertCouponDto, actor: ActorContext): Promise<CouponDto> {
    const data = this.validated(dto);

    const coupon = await this.prisma
      .$transaction(async (tx) => {
        if (data.featuredOnHomepage) await this.unfeatureOthers(tx);
        return tx.coupon.create({ data: { ...data, createdById: actor.actorId } });
      })
      .catch((error: unknown) => this.rethrowDuplicate(error, data.code));

    await this.audit.record({
      actorId: actor.actorId,
      action: 'coupon.created',
      entityType: 'coupon',
      entityId: coupon.id,
      metadata: auditSummary(coupon),
      ipAddress: actor.ipAddress,
    });

    return toCouponDto(coupon, {
      timesUsed: 0,
      totalDiscountPaise: 0,
      everUsed: false,
      now: new Date(),
    });
  }

  async update(id: string, dto: UpsertCouponDto, actor: ActorContext): Promise<CouponDto> {
    const existing = await this.prisma.coupon.findUnique({
      where: { id },
      include: { _count: { select: { redemptions: true } } },
    });
    if (!existing) throw new NotFoundException('Coupon not found');

    const data = this.validated(dto);

    // Orders keep the code they were placed with, so a rename would leave
    // them pointing at a code that no longer exists. Make a new coupon instead.
    if (existing._count.redemptions > 0 && data.code !== existing.code) {
      throw new BadRequestException(
        `${existing.code} has been used, so its code can't change. Switch it off and create a new coupon instead.`,
      );
    }

    const coupon = await this.prisma
      .$transaction(async (tx) => {
        if (data.featuredOnHomepage) await this.unfeatureOthers(tx, id);
        return tx.coupon.update({ where: { id }, data });
      })
      .catch((error: unknown) => this.rethrowDuplicate(error, data.code));

    await this.audit.record({
      actorId: actor.actorId,
      action: 'coupon.updated',
      entityType: 'coupon',
      entityId: id,
      metadata: auditSummary(coupon),
      ipAddress: actor.ipAddress,
    });

    const now = new Date();
    const usage = await this.prisma.couponRedemption.aggregate({
      where: { couponId: id, order: CouponsService.countingOrders(now) },
      _count: { _all: true },
      _sum: { discountPaise: true },
    });

    return toCouponDto(coupon, {
      timesUsed: usage._count._all,
      totalDiscountPaise: usage._sum.discountPaise ?? 0,
      everUsed: existing._count.redemptions > 0,
      now,
    });
  }

  /**
   * Deletes a coupon nobody has used. One that has been used is switched off
   * instead: orders refer to it, and the record of what was given away
   * should outlive the promotion.
   */
  async remove(id: string, actor: ActorContext): Promise<{ deleted: boolean }> {
    const coupon = await this.prisma.coupon.findUnique({
      where: { id },
      include: { _count: { select: { redemptions: true } } },
    });
    if (!coupon) throw new NotFoundException('Coupon not found');

    const used = coupon._count.redemptions > 0;

    if (used) {
      await this.prisma.coupon.update({ where: { id }, data: { isActive: false } });
    } else {
      await this.prisma.coupon.delete({ where: { id } });
    }

    await this.audit.record({
      actorId: actor.actorId,
      action: used ? 'coupon.deactivated' : 'coupon.deleted',
      entityType: 'coupon',
      entityId: id,
      metadata: { code: coupon.code },
      ipAddress: actor.ipAddress,
    });

    return { deleted: !used };
  }

  /** The cross-field rules, with messages a person can act on. */
  private validated(dto: UpsertCouponDto) {
    const code = normaliseCode(dto.code);
    if (!code) throw new BadRequestException('That code is not a valid coupon code.');

    const isPercent = dto.kind === CouponKind.PERCENT;

    if (isPercent && !dto.percentOff) {
      throw new BadRequestException('A percentage coupon needs a percentage.');
    }
    if (!isPercent && !dto.amountOffPaise) {
      throw new BadRequestException('A fixed-amount coupon needs an amount.');
    }

    const startsAt = dto.startsAt ?? null;
    const endsAt = dto.endsAt ?? null;
    if (startsAt && endsAt && endsAt <= startsAt) {
      throw new BadRequestException('The end date must be after the start date.');
    }

    return {
      code,
      description: dto.description.trim(),
      kind: dto.kind,
      percentOff: isPercent ? dto.percentOff! : null,
      amountOffPaise: isPercent ? null : dto.amountOffPaise!,
      maxDiscountPaise: isPercent ? (dto.maxDiscountPaise ?? null) : null,
      minSubtotalPaise: dto.minSubtotalPaise ?? 0,
      startsAt,
      endsAt,
      usageLimit: dto.usageLimit ?? null,
      perCustomerLimit: dto.perCustomerLimit ?? null,
      isActive: dto.isActive ?? true,
      featuredOnHomepage: dto.featuredOnHomepage ?? false,
    };
  }

  /**
   * Takes the homepage banner away from whichever coupon has it, so the one
   * being saved can. In the same transaction as that save: the banner is
   * never empty in between, and the partial unique index stops two at once.
   */
  private async unfeatureOthers(tx: TxClient, keepId?: string): Promise<void> {
    await tx.coupon.updateMany({
      where: { featuredOnHomepage: true, ...(keepId ? { id: { not: keepId } } : {}) },
      data: { featuredOnHomepage: false },
    });
  }

  private rethrowDuplicate(error: unknown, code: string): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      // Two coupons promoted at the same moment: the second waits on the
      // first's index entry and then collides with it.
      if (JSON.stringify(error.meta ?? {}).includes('on_homepage')) {
        throw new ConflictException(
          'Another coupon was put on the homepage at the same moment. Refresh and try again.',
        );
      }
      throw new ConflictException(`There is already a coupon called ${code}.`);
    }
    throw error;
  }
}

function termsOf(coupon: Coupon): CouponTerms {
  return {
    code: coupon.code,
    description: coupon.description,
    kind: coupon.kind,
    percentOff: coupon.percentOff,
    amountOffPaise: coupon.amountOffPaise,
    maxDiscountPaise: coupon.maxDiscountPaise,
    minSubtotalPaise: coupon.minSubtotalPaise,
    startsAt: coupon.startsAt,
    endsAt: coupon.endsAt,
    usageLimit: coupon.usageLimit,
    perCustomerLimit: coupon.perCustomerLimit,
    isActive: coupon.isActive,
  };
}

function stateOf(coupon: Coupon, timesUsed: number, now: Date): CouponState {
  if (!coupon.isActive) return 'OFF';
  if (coupon.startsAt && now < coupon.startsAt) return 'SCHEDULED';
  if (coupon.endsAt && now >= coupon.endsAt) return 'EXPIRED';
  if (coupon.usageLimit !== null && timesUsed >= coupon.usageLimit) return 'USED_UP';
  return 'LIVE';
}

function toCouponDto(
  coupon: Coupon,
  {
    timesUsed,
    totalDiscountPaise,
    everUsed,
    now,
  }: { timesUsed: number; totalDiscountPaise: number; everUsed: boolean; now: Date },
): CouponDto {
  return {
    id: coupon.id,
    code: coupon.code,
    description: coupon.description,
    kind: coupon.kind,
    percentOff: coupon.percentOff,
    amountOffPaise: coupon.amountOffPaise,
    maxDiscountPaise: coupon.maxDiscountPaise,
    minSubtotalPaise: coupon.minSubtotalPaise,
    startsAt: coupon.startsAt?.toISOString() ?? null,
    endsAt: coupon.endsAt?.toISOString() ?? null,
    usageLimit: coupon.usageLimit,
    perCustomerLimit: coupon.perCustomerLimit,
    isActive: coupon.isActive,
    featuredOnHomepage: coupon.featuredOnHomepage,
    state: stateOf(coupon, timesUsed, now),
    timesUsed,
    totalDiscountPaise,
    everUsed,
    createdAt: coupon.createdAt.toISOString(),
    updatedAt: coupon.updatedAt.toISOString(),
  };
}

function auditSummary(coupon: Coupon) {
  return {
    code: coupon.code,
    kind: coupon.kind,
    percentOff: coupon.percentOff,
    amountOffPaise: coupon.amountOffPaise,
    usageLimit: coupon.usageLimit,
    isActive: coupon.isActive,
    featuredOnHomepage: coupon.featuredOnHomepage,
  };
}

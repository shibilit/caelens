import { Injectable } from '@nestjs/common';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PayableStatus,
  Prisma,
  RefundStatus,
  ReturnStatus,
} from '@caelens/database';

import { ProductsService } from '../catalogue/products.service';
import { VariantsService } from '../catalogue/variants.service';
import { PrismaService } from '../prisma/prisma.service';
import { startOfBusinessDay, startOfBusinessMonth } from './business-calendar';
import type { OverviewDto } from './dto/overview.dto';

/**
 * An order that counts as a sale: not cancelled, and either cash on delivery
 * or paid. The same rule the best-seller ranking uses.
 */
const SALE: Prisma.OrderWhereInput = {
  status: { not: OrderStatus.CANCELLED },
  OR: [
    { paymentMethod: PaymentMethod.COD },
    { paymentStatus: { in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED] } },
  ],
};

/** Returns someone still has to act on. */
const OPEN_RETURNS: ReturnStatus[] = [
  ReturnStatus.REQUESTED,
  ReturnStatus.APPROVED,
  ReturnStatus.IN_TRANSIT,
  ReturnStatus.RECEIVED,
];

/**
 * The dashboard's first screen (PRD §5.1).
 *
 * Every figure is read fresh from the tables that own it, rather than kept
 * as running totals that could drift. At this shop's scale that is a dozen
 * indexed queries, run together.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
    private readonly variants: VariantsService,
  ) {}

  async overview(now = new Date()): Promise<OverviewDto> {
    const today = startOfBusinessDay(now);
    const month = startOfBusinessMonth(now);

    const [
      ordersToday,
      ordersThisMonth,
      salesThisMonth,
      salesAllTime,
      collected,
      byStatus,
      openReturns,
      refunds,
      payables,
      ranked,
      lowStock,
    ] = await Promise.all([
      this.prisma.order.count({ where: { ...SALE, placedAt: { gte: today } } }),
      this.prisma.order.count({ where: { ...SALE, placedAt: { gte: month } } }),
      this.prisma.order.aggregate({
        where: { ...SALE, placedAt: { gte: month } },
        _sum: { totalPaise: true },
      }),
      this.prisma.order.aggregate({ where: SALE, _sum: { totalPaise: true } }),
      this.prisma.order.aggregate({
        where: { status: { not: OrderStatus.CANCELLED } },
        _sum: { paidPaise: true },
      }),
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.return.count({ where: { status: { in: OPEN_RETURNS } } }),
      this.prisma.refund.groupBy({
        by: ['status'],
        _count: { _all: true },
        _sum: { amountPaise: true },
      }),
      this.prisma.supplierPayable.groupBy({ by: ['status'], _sum: { payablePaise: true } }),
      this.products.unitsSold({ days: 30, limit: 5 }),
      this.variants.lowStock(5),
    ]);

    const statusCount = (status: OrderStatus) =>
      byStatus.find((row) => row.status === status)?._count._all ?? 0;
    const refund = (status: RefundStatus) => refunds.find((row) => row.status === status);
    const payable = (status: PayableStatus) =>
      payables.find((row) => row.status === status)?._sum.payablePaise ?? 0;

    // Names come from the order lines, so a product archived or renamed since
    // still reads as what was sold.
    const names = ranked.length
      ? await this.prisma.orderItem.findMany({
          where: { productId: { in: ranked.map((row) => row.productId) } },
          distinct: ['productId'],
          orderBy: { createdAt: 'desc' },
          select: { productId: true, productName: true, productSlug: true },
        })
      : [];

    return {
      asOf: now.toISOString(),
      orders: {
        today: ordersToday,
        thisMonth: ordersThisMonth,
        delivered: statusCount(OrderStatus.DELIVERED),
        // Confirmed or being prepared: the supplier has not sent them yet.
        awaitingDispatch: statusCount(OrderStatus.CONFIRMED) + statusCount(OrderStatus.PROCESSING),
        awaitingPayment: statusCount(OrderStatus.PENDING),
      },
      sales: {
        thisMonthPaise: salesThisMonth._sum.totalPaise ?? 0,
        allTimePaise: salesAllTime._sum.totalPaise ?? 0,
        collectedPaise: collected._sum.paidPaise ?? 0,
      },
      returns: { open: openReturns },
      refunds: {
        processedCount: refund(RefundStatus.PROCESSED)?._count._all ?? 0,
        processedPaise: refund(RefundStatus.PROCESSED)?._sum.amountPaise ?? 0,
        pendingCount: refund(RefundStatus.PENDING)?._count._all ?? 0,
        failedCount: refund(RefundStatus.FAILED)?._count._all ?? 0,
      },
      supplierPayables: {
        owedNowPaise: payable(PayableStatus.ELIGIBLE),
        awaitingDeliveryPaise: payable(PayableStatus.PENDING),
        onHoldPaise: payable(PayableStatus.ON_HOLD),
      },
      bestSellers: ranked.map((row) => {
        const line = names.find((entry) => entry.productId === row.productId);
        return {
          productId: row.productId,
          name: line?.productName ?? 'Unknown product',
          slug: line?.productSlug ?? null,
          units: row.units,
          revenuePaise: row.revenuePaise,
        };
      }),
      lowStock: lowStock.map((variant) => ({
        variantId: variant.id,
        productId: variant.productId,
        productName: variant.productName,
        sku: variant.sku,
        size: variant.size,
        colorName: variant.colorName,
        stockQuantity: variant.stockQuantity,
        lowStockThreshold: variant.lowStockThreshold,
      })),
    };
  }
}

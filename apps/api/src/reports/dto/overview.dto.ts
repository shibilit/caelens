import { ApiProperty } from '@nestjs/swagger';

/** The dashboard overview. Money is paise; "sales" are orders not cancelled and COD or paid. */
export class OverviewDto {
  @ApiProperty() asOf!: string;

  @ApiProperty({
    description:
      'Sales placed today and this month (India time), delivered, awaiting dispatch and awaiting payment.',
  })
  orders!: {
    today: number;
    thisMonth: number;
    delivered: number;
    awaitingDispatch: number;
    awaitingPayment: number;
  };

  @ApiProperty({
    description:
      'Order value booked this month and all time, and money actually received from customers.',
  })
  sales!: { thisMonthPaise: number; allTimePaise: number; collectedPaise: number };

  @ApiProperty() returns!: { open: number };

  @ApiProperty()
  refunds!: {
    processedCount: number;
    processedPaise: number;
    pendingCount: number;
    failedCount: number;
  };

  @ApiProperty({ description: 'Owed to suppliers now, due once delivered, and withheld.' })
  supplierPayables!: { owedNowPaise: number; awaitingDeliveryPaise: number; onHoldPaise: number };

  @ApiProperty({ description: 'Top five by units over the last 30 days.' })
  bestSellers!: Array<{
    productId: string;
    name: string;
    slug: string | null;
    units: number;
    revenuePaise: number;
  }>;

  @ApiProperty({ description: 'The five variants furthest below their threshold.' })
  lowStock!: Array<{
    variantId: string;
    productId: string;
    productName: string;
    sku: string;
    size: string;
    colorName: string;
    stockQuantity: number;
    lowStockThreshold: number;
  }>;
}

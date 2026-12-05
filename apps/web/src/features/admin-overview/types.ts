/** The dashboard overview, as the API sends it. Money is paise. */
export interface Overview {
  asOf: string;
  orders: {
    today: number;
    thisMonth: number;
    delivered: number;
    awaitingDispatch: number;
    awaitingPayment: number;
  };
  sales: { thisMonthPaise: number; allTimePaise: number; collectedPaise: number };
  returns: { open: number };
  refunds: {
    processedCount: number;
    processedPaise: number;
    pendingCount: number;
    failedCount: number;
  };
  supplierPayables: { owedNowPaise: number; awaitingDeliveryPaise: number; onHoldPaise: number };
  bestSellers: Array<{
    productId: string;
    name: string;
    slug: string | null;
    units: number;
    revenuePaise: number;
  }>;
  lowStock: Array<{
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

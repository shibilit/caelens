export type OrderStatus =
  'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'DISPATCHED' | 'DELIVERED' | 'CANCELLED' | 'RETURNED';

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
export type PaymentMethod = 'PREPAID' | 'COD';
export type DeliverySpeed = 'STANDARD' | 'EXPRESS';

export interface Address {
  id: string;
  label: string | null;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
  isDefault: boolean;
  createdAt: string;
}

/** What a browser may tell the server about a line: which, and how many. */
export interface CartLinePayload {
  variantId: string;
  quantity: number;
  /** Only so the server can say the price moved. Never used to price. */
  displayedUnitPricePaise?: number;
}

export type QuoteAdjustmentKind =
  'PRICE_CHANGED' | 'QUANTITY_REDUCED' | 'OUT_OF_STOCK' | 'UNAVAILABLE';

export interface QuoteAdjustment {
  variantId: string;
  kind: QuoteAdjustmentKind;
  message: string;
}

export interface QuoteLine {
  variantId: string;
  productId: string | null;
  productName: string;
  productSlug: string;
  sku: string;
  size: string;
  colorName: string;
  colorHex: string;
  imageUrl: string | null;
  /** Paise, from the catalogue. */
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  availableQuantity: number;
}

export interface OrderTotals {
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  codFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  freeShippingApplied: boolean;
}

export interface DeliveryEstimate {
  serviceable: boolean;
  zoneName: string | null;
  minDays: number;
  maxDays: number;
  codAvailable: boolean;
  /** Paise. What paying in cash adds, whichever method is selected. */
  codFeePaise: number;
  /** Paise. Cash is refused above this. Null where there is no limit. */
  codMaxPaise: number | null;
  /** The speed the totals were worked out for. */
  speed: DeliverySpeed;
  standard: DeliveryOption;
  /** Null where express is not offered. */
  express: DeliveryOption | null;
}

export interface DeliveryOption {
  /** Paise, for this bag. */
  paise: number;
  minDays: number;
  maxDays: number;
}

/** What the server made of a coupon code. */
export interface CouponQuote {
  /** As the server reads it: trimmed and upper-case. */
  code: string;
  applied: boolean;
  description: string | null;
  discountPaise: number;
  /** Why it did not apply, written for the shopper. */
  message: string | null;
}

export interface CheckoutQuote {
  lines: QuoteLine[];
  adjustments: QuoteAdjustment[];
  totals: OrderTotals;
  delivery: DeliveryEstimate | null;
  canPlaceOrder: boolean;
  /** False until the shop can take money online. */
  onlinePayments: boolean;
  /** Null when no code was sent. */
  coupon: CouponQuote | null;
}

export interface OrderItem {
  id: string;
  variantId: string | null;
  productName: string;
  productSlug: string;
  sku: string;
  size: string;
  colorName: string;
  colorHex: string;
  imageUrl: string | null;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
}

export interface OrderEvent {
  id: string;
  kind: string;
  message: string;
  createdAt: string;
}

export interface TrackingUpdate {
  id: string;
  status: 'PENDING' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'FAILED' | 'RTO';
  description: string;
  location: string | null;
  occurredAt: string;
}

/** Where the parcel has got to. */
export interface OrderTracking {
  packedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  expectedAt: string | null;
  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  updates: TrackingUpdate[];
}

export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  deliverySpeed: DeliverySpeed;
  contactEmail: string;
  contactPhone: string;
  totals: OrderTotals;
  /** The coupon the discount came from, if any. */
  couponCode: string | null;
  paidPaise: number;
  currency: string;
  shippingAddress: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string | null;
    landmark: string | null;
    city: string;
    state: string;
    postalCode: string;
    countryCode: string;
  };
  estimatedMinDays: number | null;
  estimatedMaxDays: number | null;
  customerNote: string | null;
  cancellationReason: string | null;
  items: OrderItem[];
  events: OrderEvent[];
  tracking: OrderTracking;
  placedAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  isCancellable: boolean;
  /** Returned once, when a guest places an order. */
  trackingToken?: string;
}

export interface OrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  totalPaise: number;
  itemCount: number;
  placedAt: string;
  firstItemImageUrl: string | null;
  firstItemName: string;
}

export interface AddressInput {
  label?: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault?: boolean;
}

/** How each status reads on an order page. */
export const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Awaiting payment',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Being prepared',
  DISPATCHED: 'On its way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  RETURNED: 'Returned',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Not yet paid',
  PAID: 'Paid',
  FAILED: 'Payment failed',
  REFUNDED: 'Refunded',
  PARTIALLY_REFUNDED: 'Partly refunded',
};

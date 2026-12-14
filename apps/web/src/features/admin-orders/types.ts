import type {
  DeliverySpeed,
  OrderEvent,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '@/features/checkout/types';
import type { Dispatch, Payable, ReturnRequest, Shipment } from '@/features/fulfilment/types';

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  deliverySpeed: DeliverySpeed;
  totalPaise: number;
  paidPaise: number;
  itemCount: number;
  firstItemName: string;
  firstItemImageUrl: string | null;
  customerEmail: string;
  customerName: string;
  /** True when nobody was signed in: there is no account behind it. */
  isGuest: boolean;
  city: string;
  placedAt: string;
  /** What staff may move it to next. The dashboard offers only these. */
  nextStatuses: OrderStatus[];
}

export interface AdminOrderReservation {
  id: string;
  variantId: string;
  quantity: number;
  status: 'HELD' | 'COMMITTED' | 'RELEASED';
  expiresAt: string | null;
  committedAt: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
  variant: { sku: string; stockQuantity: number } | null;
}

/** The full record, including what the customer never sees. */
export interface AdminOrderDetail {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  deliverySpeed: DeliverySpeed;

  contactEmail: string;
  contactPhone: string;

  subtotalPaise: number;
  discountPaise: number;
  /** The coupon the discount came from, if any. */
  couponCode: string | null;
  shippingPaise: number;
  codFeePaise: number;
  taxPaise: number;
  totalPaise: number;
  paidPaise: number;
  currency: string;

  shipFullName: string;
  shipPhone: string;
  shipLine1: string;
  shipLine2: string | null;
  shipLandmark: string | null;
  shipCity: string;
  shipState: string;
  shipPostalCode: string;

  estimatedMinDays: number | null;
  estimatedMaxDays: number | null;
  customerNote: string | null;
  internalNote: string | null;
  cancellationReason: string | null;

  placedAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;

  items: OrderItem[];
  /** Includes staff-only notes, unlike the customer's view. */
  events: Array<OrderEvent & { isCustomerVisible: boolean }>;
  reservations: AdminOrderReservation[];
  user: { id: string; email: string; firstName: string | null; lastName: string | null } | null;
  shippingZone: { id: string; name: string } | null;
  nextStatuses: OrderStatus[];

  /** The supplier side, so one page answers "where is it?". */
  dispatch: Dispatch | null;
  shipments: Shipment[];
  payable: AdminOrderPayable | null;
  returns: Array<Pick<ReturnRequest, 'id' | 'returnNumber' | 'status' | 'reason'>>;
}

/** The payable as the order page sees it — without the order it belongs to. */
export interface AdminOrderPayable {
  id: string;
  status: Payable['status'];
  amountPaise: number;
  shippingAdjustmentPaise: number;
  deductionPaise: number;
  payablePaise: number;
  eligibleAt: string | null;
  holdReason: string | null;
  supplier: { name: string; code: string };
}

export interface AdminOrderCounts {
  byStatus: Record<OrderStatus, number>;
  needingAttention: number;
  awaitingPayment: number;
  /** Paise actually collected, not promised. */
  collectedPaise: number;
}

export interface ShippingZone {
  id: string;
  name: string;
  pincodePrefixes: string[];
  feePaise: number;
  freeAbovePaise: number | null;
  codAvailable: boolean;
  codFeePaise: number;
  codMaxPaise: number | null;
  minDays: number;
  maxDays: number;
  /** All three are null where express is not offered. */
  expressExtraPaise: number | null;
  expressMinDays: number | null;
  expressMaxDays: number | null;
  isDefault: boolean;
  isActive: boolean;
}

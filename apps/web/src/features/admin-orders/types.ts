import type {
  OrderEvent,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '@/features/checkout/types';

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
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

  contactEmail: string;
  contactPhone: string;

  subtotalPaise: number;
  discountPaise: number;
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
  minDays: number;
  maxDays: number;
  isDefault: boolean;
  isActive: boolean;
}

export type DispatchStatus =
  'REQUESTED' | 'CONFIRMED' | 'PACKED' | 'DISPATCHED' | 'REJECTED' | 'CANCELLED';

export type ShipmentStatus =
  'PENDING' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'FAILED' | 'RTO';

export type PayableStatus = 'PENDING' | 'ELIGIBLE' | 'ON_HOLD' | 'SETTLED' | 'CANCELLED';

export type ReturnStatus =
  'REQUESTED' | 'APPROVED' | 'REJECTED' | 'IN_TRANSIT' | 'RECEIVED' | 'RESOLVED' | 'CANCELLED';

export type ReturnedCondition = 'GOOD' | 'DAMAGED' | 'WRONG_ITEM';

export interface Supplier {
  id: string;
  name: string;
  code: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  paymentTerms: string | null;
  settlementDays: number;
  isActive: boolean;
  _count?: { products: number; dispatches: number };
}

export interface Dispatch {
  id: string;
  orderId: string;
  supplierId: string;
  status: DispatchStatus;
  costPaise: number;
  note: string | null;
  supplierNote: string | null;
  rejectionReason: string | null;
  requestedAt: string;
  dispatchedAt: string | null;
}

export interface ShipmentEvent {
  id: string;
  status: ShipmentStatus;
  description: string;
  location: string | null;
  occurredAt: string;
  source: string;
}

export interface Shipment {
  id: string;
  orderId: string;
  status: ShipmentStatus;
  courierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippingCostPaise: number;
  shippingPaidBy: 'CAELENS' | 'SUPPLIER' | 'CUSTOMER';
  shippingRecoveredPaise: number;
  shippedAt: string | null;
  deliveredAt: string | null;
  events?: ShipmentEvent[];
}

export interface Payable {
  id: string;
  orderId: string;
  status: PayableStatus;
  amountPaise: number;
  shippingAdjustmentPaise: number;
  deductionPaise: number;
  deductionNote: string | null;
  payablePaise: number;
  eligibleAt: string | null;
  holdReason: string | null;
  order: { orderNumber: string; placedAt: string; totalPaise: number; status: string };
  supplier: { id: string; name: string; code: string };
  settlement: { id: string; reference: string; paidAt: string } | null;
}

export interface PayableSummary {
  supplier: { id: string; name: string; code: string };
  eligiblePaise: number;
  pendingPaise: number;
  onHoldPaise: number;
  settledPaise: number;
  eligibleCount: number;
}

export interface Settlement {
  id: string;
  reference: string;
  method: string | null;
  amountPaise: number;
  paidAt: string;
  note: string | null;
  supplier: { name: string; code: string };
  _count: { payables: number };
}

export interface ReturnLine {
  id: string;
  orderItemId: string;
  quantity: number;
  condition: ReturnedCondition | null;
  restocked: boolean;
  note: string | null;
  orderItem: {
    productName: string;
    sku: string;
    size: string;
    colorName: string;
    unitPricePaise: number;
    quantity: number;
  };
}

export interface ReturnRequest {
  id: string;
  returnNumber: string;
  kind: 'REFUND' | 'EXCHANGE';
  status: ReturnStatus;
  reason: string;
  customerNote: string | null;
  internalNote: string | null;
  rejectionReason: string | null;
  approvedRefundPaise: number | null;
  requestedAt: string;
  items: ReturnLine[];
  order: { id: string; orderNumber: string; contactEmail: string; totalPaise: number };
}

export const DISPATCH_LABELS: Record<DispatchStatus, string> = {
  REQUESTED: 'Sent to supplier',
  CONFIRMED: 'Supplier confirmed',
  PACKED: 'Packed',
  DISPATCHED: 'Handed to courier',
  REJECTED: 'Supplier declined',
  CANCELLED: 'Cancelled',
};

export const SHIPMENT_LABELS: Record<ShipmentStatus, string> = {
  PENDING: 'With the courier',
  IN_TRANSIT: 'In transit',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Delivery failed',
  RTO: 'Returned to sender',
};

export const PAYABLE_LABELS: Record<PayableStatus, string> = {
  PENDING: 'Not owed yet',
  ELIGIBLE: 'Payable now',
  ON_HOLD: 'On hold',
  SETTLED: 'Paid',
  CANCELLED: 'Cancelled',
};

export const RETURN_LABELS: Record<ReturnStatus, string> = {
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  REJECTED: 'Declined',
  IN_TRANSIT: 'On its way back',
  RECEIVED: 'Received',
  RESOLVED: 'Closed',
  CANCELLED: 'Cancelled',
};

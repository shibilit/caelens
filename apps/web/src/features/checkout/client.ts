'use client';

import { markFields } from '@/components/ui/field-errors';
import { publicApiUrl } from '@/lib/env';
import { readErrors } from '@/lib/form-errors';
import type {
  Address,
  AddressInput,
  CartLinePayload,
  CheckoutQuote,
  DeliverySpeed,
  Order,
  PaymentMethod,
  QuoteAdjustment,
} from './types';

/** An API error with the message the API wrote for a person. */
export class CheckoutError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Set when the bag changed under the shopper mid-checkout. */
    readonly adjustments?: QuoteAdjustment[],
  ) {
    super(message);
    this.name = 'CheckoutError';
  }
}

async function call<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;

  const response = await fetch(`${publicApiUrl.replace(/\/$/, '')}${path}`, {
    // Carries the session cookie when there is one. Checkout works either
    // way — with it the order is filed against the account, without it the
    // order is a guest's.
    credentials: 'include',
    ...rest,
    headers: {
      accept: 'application/json',
      ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
  });

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const body = (payload ?? {}) as {
      message?: string | string[];
      details?: unknown;
      adjustments?: QuoteAdjustment[];
    };
    const { fields, message } = readErrors(body.message, body.details);
    if (Object.keys(fields).length > 0) markFields(fields);

    throw new CheckoutError(
      message ?? 'Something went wrong. Please try again.',
      response.status,
      body.adjustments,
    );
  }

  return payload as T;
}

export async function quoteCheckout(input: {
  items: CartLinePayload[];
  postalCode?: string;
  paymentMethod?: PaymentMethod;
  couponCode?: string;
  deliverySpeed?: DeliverySpeed;
}): Promise<CheckoutQuote> {
  return call<CheckoutQuote>('/checkout/quote', { method: 'POST', json: input });
}

export async function placeOrder(input: {
  items: CartLinePayload[];
  paymentMethod: PaymentMethod;
  deliverySpeed?: DeliverySpeed;
  addressId?: string;
  address?: AddressInput;
  contactEmail: string;
  contactPhone: string;
  customerNote?: string;
  saveAddress?: boolean;
  couponCode?: string;
  idempotencyKey: string;
}): Promise<Order> {
  return call<Order>('/orders', { method: 'POST', json: input });
}

export interface CheckoutSession {
  keyId: string;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  orderNumber: string;
  contactEmail: string;
  contactPhone: string;
}

/** Opens a gateway order so Checkout can be brought up for it. */
export async function startPayment(
  orderNumber: string,
  proof: { trackingToken?: string; contactEmail?: string } = {},
): Promise<CheckoutSession> {
  return call<CheckoutSession>('/payments/checkout-session', {
    method: 'POST',
    // A guest shows the order is theirs with their link token or their email;
    // a signed-in customer's session is enough on its own.
    json: { orderNumber, ...proof },
  });
}

/**
 * Reports a completed Checkout payment.
 *
 * `razorpay_order_id` is deliberately not sent. The server verifies the
 * signature against the order id it stored, so a caller cannot supply both
 * halves of a matched pair.
 */
export async function confirmPayment(input: {
  orderNumber: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<{ status: string; orderNumber: string }> {
  return call('/payments/confirm', { method: 'POST', json: input });
}

/**
 * "I have paid — check it."
 *
 * Asks the server to look at what the payment provider says about this order.
 * It can only ever find a payment that really happened: the answer comes from
 * the provider, not from anything sent here.
 */
export async function verifyPayment(
  orderNumber: string,
  proof: { trackingToken?: string; contactEmail?: string } = {},
): Promise<{ status: string; orderStatus: string; orderNumber: string }> {
  return call('/payments/verify', { method: 'POST', json: { orderNumber, ...proof } });
}

export async function listAddresses(): Promise<Address[]> {
  return call<Address[]>('/addresses');
}

export async function saveAddress(input: AddressInput): Promise<Address> {
  return call<Address>('/addresses', { method: 'POST', json: input });
}

export async function updateAddress(id: string, input: AddressInput): Promise<Address> {
  return call<Address>(`/addresses/${id}`, { method: 'PATCH', json: input });
}

export async function makeAddressDefault(id: string): Promise<Address> {
  return call<Address>(`/addresses/${id}/default`, { method: 'POST' });
}

export async function removeAddress(id: string): Promise<void> {
  await call<void>(`/addresses/${id}`, { method: 'DELETE' });
}

export async function cancelOrder(orderNumber: string, reason?: string): Promise<Order> {
  return call<Order>(`/orders/${orderNumber}/cancel`, { method: 'POST', json: { reason } });
}

/** Cancellation for a guest, who has a tracking token instead of a session. */
export async function cancelTrackedOrder(token: string, reason?: string): Promise<Order> {
  return call<Order>(`/orders/tracked/cancel?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    json: { reason },
  });
}

/** Asks to return part of a delivered order. Signed-in customers only. */
export async function requestReturn(
  orderNumber: string,
  input: {
    items: Array<{ orderItemId: string; quantity: number }>;
    reason: string;
    customerNote?: string;
  },
): Promise<unknown> {
  return call(`/returns/orders/${encodeURIComponent(orderNumber)}`, {
    method: 'POST',
    json: input,
  });
}

/** One of the signed-in customer's orders, as it stands now. */
export async function fetchOrder(orderNumber: string): Promise<Order> {
  return call<Order>(`/orders/${encodeURIComponent(orderNumber)}`, { cache: 'no-store' });
}

/** A guest's order from the token in their link, as it stands now. */
export async function fetchTrackedOrder(token: string): Promise<Order> {
  return call<Order>(`/orders/tracked?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
}

export async function trackOrder(orderNumber: string, contactEmail: string): Promise<Order> {
  return call<Order>('/orders/track', { method: 'POST', json: { orderNumber, contactEmail } });
}

/**
 * A key that identifies this attempt to place an order.
 *
 * Generated once when the checkout form mounts and reused for every retry, so
 * a double-click, a flaky connection or an impatient refresh cannot place two
 * orders. A new key is only minted for a genuinely new attempt.
 */
export function newIdempotencyKey(): string {
  return `co-${crypto.randomUUID()}`;
}

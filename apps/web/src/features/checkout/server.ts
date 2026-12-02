import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import { getServerApiUrl } from '@/lib/env';
import type { Address, Order, OrderSummary } from './types';

export async function getMyOrders(): Promise<OrderSummary[]> {
  return (await apiGetAsUser<OrderSummary[]>('/orders')) ?? [];
}

export async function getMyOrder(orderNumber: string): Promise<Order | null> {
  return apiGetAsUser<Order>(`/orders/${encodeURIComponent(orderNumber)}`);
}

export async function getMyAddresses(): Promise<Address[]> {
  return (await apiGetAsUser<Address[]>('/addresses')) ?? [];
}

/**
 * A guest's order, from the tracking token on their confirmation link.
 *
 * No session is involved, so this is a plain server-side read rather than a
 * cookie-forwarding one — and it is never cached, because an order's status
 * is the whole reason someone opens the page.
 */
export async function getTrackedOrder(token: string): Promise<Order | null> {
  if (!token) return null;

  try {
    const response = await fetch(
      `${getServerApiUrl().replace(/\/$/, '')}/orders/tracked?token=${encodeURIComponent(token)}`,
      {
        cache: 'no-store',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      },
    );

    if (!response.ok) return null;
    return (await response.json()) as Order;
  } catch {
    return null;
  }
}

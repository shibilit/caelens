import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import type { Paginated } from '@/features/catalogue/types';
import type { AdminOrderCounts, AdminOrderDetail, AdminOrderRow, ShippingZone } from './types';

export async function getAdminOrders(params: {
  q?: string;
  status?: string;
  paymentStatus?: string;
  page?: number;
}): Promise<Paginated<AdminOrderRow>> {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.status) query.set('status', params.status);
  if (params.paymentStatus) query.set('paymentStatus', params.paymentStatus);
  if (params.page && params.page > 1) query.set('page', String(params.page));

  const result = await apiGetAsUser<Paginated<AdminOrderRow>>(`/admin/orders?${query.toString()}`);

  return (
    result ?? {
      items: [],
      meta: { page: 1, pageSize: 25, totalItems: 0, totalPages: 1, hasNextPage: false },
    }
  );
}

export async function getAdminOrder(id: string): Promise<AdminOrderDetail | null> {
  return apiGetAsUser<AdminOrderDetail>(`/admin/orders/${id}`);
}

export async function getOrderCounts(): Promise<AdminOrderCounts | null> {
  return apiGetAsUser<AdminOrderCounts>('/admin/orders/counts');
}

export async function getShippingZones(): Promise<ShippingZone[]> {
  return (await apiGetAsUser<ShippingZone[]>('/admin/shipping/zones')) ?? [];
}

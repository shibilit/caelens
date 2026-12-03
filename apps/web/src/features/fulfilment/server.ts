import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import type { Payable, PayableSummary, ReturnRequest, Settlement, Supplier } from './types';

export async function getSuppliers(): Promise<Supplier[]> {
  return (await apiGetAsUser<Supplier[]>('/admin/suppliers')) ?? [];
}

export async function getPayables(params: {
  supplierId?: string;
  status?: string;
}): Promise<Payable[]> {
  const query = new URLSearchParams();
  if (params.supplierId) query.set('supplierId', params.supplierId);
  if (params.status) query.set('status', params.status);

  return (await apiGetAsUser<Payable[]>(`/admin/fulfilment/payables?${query.toString()}`)) ?? [];
}

export async function getPayableSummary(): Promise<PayableSummary[]> {
  return (await apiGetAsUser<PayableSummary[]>('/admin/fulfilment/payables/summary')) ?? [];
}

export async function getSettlements(): Promise<Settlement[]> {
  return (await apiGetAsUser<Settlement[]>('/admin/fulfilment/settlements')) ?? [];
}

export async function getReturns(status?: string): Promise<ReturnRequest[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return (await apiGetAsUser<ReturnRequest[]>(`/admin/returns${query}`)) ?? [];
}

export async function getReturn(id: string): Promise<ReturnRequest | null> {
  return apiGetAsUser<ReturnRequest>(`/admin/returns/${id}`);
}

/** Items on an order this supplier has no cost price for. */
export async function getUnpricedItems(
  orderId: string,
  supplierId: string,
): Promise<Array<{ sku: string; productName: string; size: string }>> {
  return (
    (await apiGetAsUser<Array<{ sku: string; productName: string; size: string }>>(
      `/admin/fulfilment/orders/${orderId}/unpriced?supplierId=${supplierId}`,
    )) ?? []
  );
}

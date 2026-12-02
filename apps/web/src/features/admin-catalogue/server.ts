import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import type { CategorySummary, ColorSummary, Paginated } from '@/features/catalogue/types';
import type { AdminProductDetail, AdminProductRow, LowStockRow } from './types';

export async function getAdminProducts(params: {
  q?: string;
  status?: string;
  page?: number;
  /** Defaults to a screenful. Raised when a form needs a whole dropdown. */
  pageSize?: number;
}): Promise<Paginated<AdminProductRow>> {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.status) query.set('status', params.status);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  query.set('pageSize', String(params.pageSize ?? 25));

  const result = await apiGetAsUser<Paginated<AdminProductRow>>(
    `/admin/catalogue/products?${query.toString()}`,
  );

  return (
    result ?? {
      items: [],
      meta: { page: 1, pageSize: 25, totalItems: 0, totalPages: 1, hasNextPage: false },
    }
  );
}

export async function getAdminProduct(id: string): Promise<AdminProductDetail | null> {
  return apiGetAsUser<AdminProductDetail>(`/admin/catalogue/products/${id}`);
}

export async function getAdminCategories(): Promise<CategorySummary[]> {
  return (await apiGetAsUser<CategorySummary[]>('/admin/catalogue/categories')) ?? [];
}

export async function getAdminColors(): Promise<ColorSummary[]> {
  return (await apiGetAsUser<ColorSummary[]>('/admin/catalogue/colors')) ?? [];
}

export async function getLowStock(): Promise<LowStockRow[]> {
  return (await apiGetAsUser<LowStockRow[]>('/admin/catalogue/inventory/low-stock')) ?? [];
}

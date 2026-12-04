import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import type { AdminCoupon } from './types';

export async function getAdminCoupons(): Promise<AdminCoupon[]> {
  return (await apiGetAsUser<AdminCoupon[]>('/admin/coupons')) ?? [];
}

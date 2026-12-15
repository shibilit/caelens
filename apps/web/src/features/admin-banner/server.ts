import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import type { BannerPanel } from './types';

export async function getAdminBanner(): Promise<BannerPanel[]> {
  return (await apiGetAsUser<BannerPanel[]>('/admin/banner')) ?? [];
}

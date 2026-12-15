import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import type { AdminAnnouncement } from './types';

export async function getAdminAnnouncements(): Promise<AdminAnnouncement[]> {
  return (await apiGetAsUser<AdminAnnouncement[]>('/admin/announcements')) ?? [];
}

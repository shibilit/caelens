import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import type { Paginated } from '@/features/catalogue/types';
import type { Subscriber, SubscriberCounts } from './types';

export type SubscriberList = Paginated<Subscriber> & { counts: SubscriberCounts };

export async function getSubscribers(params: {
  q?: string;
  status?: string;
  page?: number;
}): Promise<SubscriberList | null> {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.status) query.set('status', params.status);
  if (params.page && params.page > 1) query.set('page', String(params.page));

  return apiGetAsUser<SubscriberList>(`/admin/newsletter/subscribers?${query.toString()}`);
}

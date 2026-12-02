import 'server-only';

import { apiGetAsUser } from '@/features/auth/session';
import type {
  ActiveOverride,
  AdminCampaign,
  RotationHistoryRow,
  RotationSettings,
  SceneTheme,
} from '@/features/homepage/campaign-admin-types';

/**
 * Everything the Homepage Experience Manager needs, in one round of reads.
 *
 * Each call answers with an empty value rather than throwing when the API is
 * down: a dashboard that renders its shell and says "nothing here" is more
 * use to an admin than an error page, and the mutations will report the real
 * failure as soon as one is attempted.
 */
export async function getAdminCampaigns(): Promise<AdminCampaign[]> {
  return (await apiGetAsUser<AdminCampaign[]>('/admin/homepage/campaigns')) ?? [];
}

export async function getActiveOverride(): Promise<ActiveOverride | null> {
  return apiGetAsUser<ActiveOverride>('/admin/homepage/overrides/active');
}

export async function getRotationSettings(): Promise<RotationSettings | null> {
  return apiGetAsUser<RotationSettings>('/admin/homepage/rotation');
}

export async function getRotationHistory(): Promise<RotationHistoryRow[]> {
  return (await apiGetAsUser<RotationHistoryRow[]>('/admin/homepage/history')) ?? [];
}

export async function getSceneThemes(): Promise<SceneTheme[]> {
  return (await apiGetAsUser<SceneTheme[]>('/admin/homepage/themes')) ?? [];
}

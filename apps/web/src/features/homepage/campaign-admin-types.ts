/**
 * The shapes the dashboard reads from `/admin/homepage/*`.
 *
 * Deliberately separate from `campaign-types.ts`: that file is the contract
 * the storefront renders — flattened, resolved, with no scheduling in it.
 * This one is the raw record an admin edits, and the two drift apart on
 * purpose.
 */

export type CampaignStatus = 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'ARCHIVED';
export type RotationInterval = 'HOUR' | 'DAY' | 'WEEK';
export type SelectionStrategy = 'ROUND_ROBIN' | 'RANDOM' | 'WEIGHTED';
export type SelectionMode = 'OVERRIDE' | 'SCHEDULED' | 'ROTATION' | 'FALLBACK';
export type OverrideStatus = 'ACTIVE' | 'EXPIRED' | 'CANCELLED';

export interface CampaignSchedule {
  id: string;
  campaignId: string;
  startAt: string;
  endAt: string;
  timezone: string;
}

export interface AdminCampaign {
  id: string;
  name: string;
  slug: string;
  status: CampaignStatus;

  garmentAssetId: string;
  backdropAssetId: string | null;
  themeId: string | null;
  productId: string | null;

  overline: string;
  headingTop: string;
  headingBottom: string;
  subtitle: string;
  buttonText: string;
  buttonUrl: string;

  priority: number;
  rotationWeight: number;
  isEligibleForRotation: boolean;

  createdAt: string;
  updatedAt: string;

  garmentAsset: { id: string; name: string; imageUrl: string; modelUrl: string | null };
  theme: { id: string; name: string } | null;
  product: { id: string; name: string; slug: string } | null;
  schedules: CampaignSchedule[];
  _count: { history: number };

  /** True for the one campaign the selection engine has chosen right now. */
  isLive: boolean;
}

export interface ActiveOverride {
  id: string;
  campaignId: string;
  startsAt: string;
  expiresAt: string;
  note: string | null;
  status: OverrideStatus;
  campaign: { id: string; name: string; slug: string };
}

export interface RotationSettings {
  id: string;
  enabled: boolean;
  interval: RotationInterval;
  intervalCount: number;
  avoidRecentCount: number;
  strategy: SelectionStrategy;
  timezone: string;
}

export interface RotationHistoryRow {
  id: string;
  periodKey: string;
  campaignId: string;
  productId: string | null;
  mode: SelectionMode;
  activeDate: string;
  selectedAt: string;
  campaign: { id: string; name: string; slug: string };
}

export interface SceneTheme {
  id: string;
  name: string;
  backgroundColor: string;
  ringEnabled: boolean;
  ringColor: string;
  ringSpeed: number;
  lightIntensity: number;
  isDefault: boolean;
}

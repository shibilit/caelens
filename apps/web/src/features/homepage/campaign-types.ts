export type SelectionMode = 'OVERRIDE' | 'SCHEDULED' | 'ROTATION' | 'FALLBACK';

export interface CampaignTheme {
  backgroundColor: string;
  ringEnabled: boolean;
  ringColor: string;
  ringSpeed: number;
  lightIntensity: number;
}

export interface CampaignGarment {
  imageUrl: string;
  modelUrl: string | null;
  altText: string;
  showRings: boolean;
  maskEdges: boolean;
  scalePercent: number;
  offsetYPercent: number;
}

export interface CampaignBackdrop {
  imageUrl: string;
  focalPoint: string;
  scrimStrength: number;
  altText: string;
}

/** What the homepage renders. Matches the contract in PRD §12. */
export interface ActiveCampaign {
  campaignId: string | null;
  selectionMode: SelectionMode;
  /** The rotation period this answer belongs to. */
  periodKey: string;

  overline: string;
  headingTop: string;
  headingBottom: string;
  subtitle: string;
  buttonText: string;
  buttonUrl: string;

  product: { id: string; name: string; slug: string } | null;
  garment: CampaignGarment | null;
  backdrop: CampaignBackdrop | null;
  theme: CampaignTheme;
}

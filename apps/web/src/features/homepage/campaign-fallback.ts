import { DEFAULT_HERO_BACKDROP } from '@/components/home/hero-backdrop';
import { DEFAULT_HERO_GARMENT } from '@/components/home/hero-garment';
import type { ActiveCampaign } from '@/features/homepage/campaign-types';

/**
 * The hero when the campaign system has nothing to show.
 *
 * Used when the API is unreachable, when an admin has published no campaign
 * yet, and on a fresh install. It lives in its own module rather than beside
 * the fetcher because the hero is a client component and the fetcher is
 * `server-only`: the shop window must have something in it either way.
 */
export const FALLBACK_CAMPAIGN: ActiveCampaign = {
  campaignId: null,
  selectionMode: 'FALLBACK',
  periodKey: 'fallback',
  overline: "Men's Fashion",
  headingTop: 'Elevate',
  headingBottom: 'Your Style',
  subtitle: 'Premium everyday wear for modern men.',
  buttonText: 'Shop Now',
  buttonUrl: '/shop',
  product: null,
  garment: {
    imageUrl: DEFAULT_HERO_GARMENT.url,
    modelUrl: null,
    altText: DEFAULT_HERO_GARMENT.alt ?? '',
    showRings: DEFAULT_HERO_GARMENT.showRings ?? false,
    maskEdges: false,
    scalePercent: 100,
    offsetYPercent: 0,
  },
  backdrop: {
    imageUrl: DEFAULT_HERO_BACKDROP.url,
    focalPoint: DEFAULT_HERO_BACKDROP.focalPoint ?? '50% 50%',
    scrimStrength: DEFAULT_HERO_BACKDROP.scrimStrength ?? 70,
    altText: '',
  },
  theme: {
    backgroundColor: '#171411',
    ringEnabled: true,
    ringColor: '#dda66d',
    ringSpeed: 0.08,
    lightIntensity: 1,
  },
};

import 'server-only';

import { FALLBACK_CAMPAIGN } from '@/features/homepage/campaign-fallback';
import type { ActiveCampaign } from '@/features/homepage/campaign-types';
import { getServerApiUrl } from '@/lib/env';

/**
 * The campaigns the hero shows.
 *
 * Revalidated every minute rather than per request: the homepage is
 * otherwise static, the rotation period is a day, and an admin change
 * appearing within a minute is well inside what "immediately" means for a
 * shop window. A publish from the admin panel revalidates the tag, so the
 * usual case is immediate anyway.
 */
const REVALIDATE_SECONDS = 60;

async function get<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}${path}`, {
      next: { revalidate: REVALIDATE_SECONDS, tags: ['homepage-campaign'] },
      signal: AbortSignal.timeout(5000),
      headers: { accept: 'application/json' },
    });

    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    // The storefront must never lose its hero because the API is slow.
    return null;
  }
}

/**
 * Every campaign the hero's rail can show, the live one first.
 *
 * The rail is fetched whole rather than one campaign at a time, so switching
 * between them is instant and the only thing that has to load is the
 * garment texture.
 */
export async function getHeroCampaigns(): Promise<ActiveCampaign[]> {
  const rail = await get<ActiveCampaign[]>('/homepage/campaigns/rail');

  if (rail && rail.length > 0) {
    // A campaign with no garment cannot be rendered; drop it rather than
    // letting the rail show an empty stage.
    const usable = rail.filter((campaign) => campaign.garment !== null);
    if (usable.length > 0) return usable;
  }

  const active = await get<ActiveCampaign>('/homepage/active-campaign');

  if (active?.garment) {
    // With hero assets uploaded but no campaign written yet, the API answers
    // with the assets and empty copy. Keep the admin's artwork and borrow the
    // bundled words rather than rendering a hero with no headline.
    return [
      active.headingTop
        ? active
        : {
            ...active,
            overline: active.overline || FALLBACK_CAMPAIGN.overline,
            headingTop: FALLBACK_CAMPAIGN.headingTop,
            headingBottom: FALLBACK_CAMPAIGN.headingBottom,
            subtitle: active.subtitle || FALLBACK_CAMPAIGN.subtitle,
          },
    ];
  }

  return [FALLBACK_CAMPAIGN];
}

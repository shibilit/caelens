import 'server-only';

import { DEFAULT_HERO_BACKDROP, type HeroBackdrop } from '@/components/home/hero-backdrop';
import { getServerApiUrl } from '@/lib/env';
import type { HeroBackdropSummary } from '@/features/homepage/types';

/**
 * The backdrop the homepage should render.
 *
 * Falls back to the bundled photograph whenever the API has nothing set or
 * cannot be reached — the storefront must never render without a hero because
 * the backend is having a bad day.
 */
export async function getActiveBackdrop(): Promise<HeroBackdrop> {
  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}/homepage/backdrop`, {
      // Short revalidate rather than no-store: the homepage is otherwise
      // static, and an admin change appearing within a minute is fine.
      next: { revalidate: 60, tags: ['hero-backdrop'] },
      signal: AbortSignal.timeout(4000),
    });

    if (!response.ok) return DEFAULT_HERO_BACKDROP;

    const backdrop = (await response.json()) as HeroBackdropSummary | null;
    if (!backdrop) return DEFAULT_HERO_BACKDROP;

    return {
      url: backdrop.imageUrl,
      focalPoint: backdrop.focalPoint,
      scrimStrength: backdrop.scrimStrength,
      alt: backdrop.altText,
    };
  } catch {
    return DEFAULT_HERO_BACKDROP;
  }
}

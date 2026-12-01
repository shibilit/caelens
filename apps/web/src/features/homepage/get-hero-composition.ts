import 'server-only';

import { DEFAULT_HERO_BACKDROP, type HeroBackdrop } from '@/components/home/hero-backdrop';
import { DEFAULT_HERO_GARMENT, type HeroGarment } from '@/components/home/hero-garment';
import type { HeroAsset, HeroComposition } from '@/features/homepage/types';
import { getServerApiUrl } from '@/lib/env';

export interface ResolvedHero {
  backdrop: HeroBackdrop;
  garment: HeroGarment;
}

/**
 * What the homepage hero should render.
 *
 * Falls back to the bundled artwork for anything the API has not set or
 * cannot supply — the storefront must never render without a hero because the
 * backend is having a bad day.
 */
export async function getHeroComposition(): Promise<ResolvedHero> {
  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}/homepage/hero`, {
      // Short revalidate rather than no-store: the homepage is otherwise
      // static, and an admin change appearing within a minute is fine.
      next: { revalidate: 60, tags: ['hero'] },
      signal: AbortSignal.timeout(4000),
    });

    if (!response.ok) return fallback();

    const composition = (await response.json()) as HeroComposition;

    return {
      backdrop: composition.backdrop ? toBackdrop(composition.backdrop) : DEFAULT_HERO_BACKDROP,
      garment: composition.garment ? toGarment(composition.garment) : DEFAULT_HERO_GARMENT,
    };
  } catch {
    return fallback();
  }
}

function fallback(): ResolvedHero {
  return { backdrop: DEFAULT_HERO_BACKDROP, garment: DEFAULT_HERO_GARMENT };
}

function toBackdrop(asset: HeroAsset): HeroBackdrop {
  return {
    url: asset.imageUrl,
    focalPoint: asset.focalPoint,
    scrimStrength: asset.scrimStrength,
    alt: asset.altText,
  };
}

function toGarment(asset: HeroAsset): HeroGarment {
  return {
    url: asset.imageUrl,
    modelUrl: asset.modelUrl,
    alt: asset.altText,
    showRings: asset.showRings,
    maskEdges: asset.maskEdges,
    scalePercent: asset.scalePercent,
    offsetYPercent: asset.offsetYPercent,
  };
}

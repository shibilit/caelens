import 'server-only';

import { getServerApiUrl } from '@/lib/env';

export interface BannerPhoto {
  position: number;
  imageUrl: string;
  altText: string;
}

/**
 * The photographs the owner put in the banner, left to right. Empty means
 * none, and the shop shows its film. Revalidated every minute like the rest
 * of the home page; an unreachable API also answers empty, so the banner
 * never goes blank.
 */
export async function getBannerPhotos(): Promise<BannerPhoto[]> {
  try {
    const response = await fetch(`${getServerApiUrl().replace(/\/$/, '')}/banner`, {
      next: { revalidate: 60, tags: ['banner'] },
      signal: AbortSignal.timeout(5000),
      headers: { accept: 'application/json' },
    });

    if (!response.ok) return [];
    return (await response.json()) as BannerPhoto[];
  } catch {
    return [];
  }
}

import Image from 'next/image';

export interface HeroBackdrop {
  /** Image URL. Local path today, Cloudflare R2 URL once admin uploads land. */
  url: string;
  /** CSS object-position, so an admin can reframe a photo without re-cropping it. */
  focalPoint?: string;
  /** 0-100. How strongly the left side is darkened for text legibility. */
  scrimStrength?: number;
  /** Accessible description. Empty string marks the image as decorative. */
  alt?: string;
}

export const DEFAULT_HERO_BACKDROP: HeroBackdrop = {
  url: '/images/hero/backdrop-boutique.webp',
  focalPoint: '50% 50%',
  scrimStrength: 70,
  alt: '',
};

/**
 * Photographic backdrop behind the hero.
 *
 * The photograph carries the warmth and depth of the scene; the scrims only
 * buy legibility for the copy on the left and let the section below blend in.
 * Everything here is data so the Homepage Experience Manager can swap the
 * image, its framing and the scrim without a deploy.
 */
export function HeroBackdropLayer({ backdrop }: { backdrop: HeroBackdrop }) {
  const strength = Math.min(100, Math.max(0, backdrop.scrimStrength ?? 70)) / 100;

  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <Image
        src={backdrop.url}
        alt={backdrop.alt ?? ''}
        fill
        priority
        sizes="100vw"
        className="object-cover"
        style={{ objectPosition: backdrop.focalPoint ?? '50% 50%' }}
      />

      {/* Legibility scrim: heavy on the left where the headline sits, clearing
          to nothing on the right so the rail of garments stays visible. */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(90deg,
            rgba(14,11,9,${(0.94 * strength).toFixed(3)}) 0%,
            rgba(14,11,9,${(0.88 * strength).toFixed(3)}) 24%,
            rgba(14,11,9,${(0.55 * strength).toFixed(3)}) 46%,
            rgba(14,11,9,${(0.22 * strength).toFixed(3)}) 68%,
            rgba(14,11,9,${(0.08 * strength).toFixed(3)}) 100%)`,
        }}
      />

      {/* Keeps the transparent header readable over a bright photograph. */}
      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/55 via-black/20 to-transparent" />

      {/* Settles the floor and hands over to the cream section below. */}
      <div className="absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-[#0e0b09] via-[#0e0b09]/55 to-transparent" />
    </div>
  );
}

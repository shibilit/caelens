'use client';

import Image from 'next/image';

import { DEFAULT_HERO_BACKDROP } from '@/components/home/hero-backdrop';
import { DEFAULT_HERO_GARMENT } from '@/components/home/hero-garment';

export interface PreviewInput {
  overline: string;
  headingTop: string;
  headingBottom: string;
  subtitle: string;
  buttonText: string;
  garmentUrl: string | null;
  garmentAlt: string;
  garmentScalePercent: number;
  garmentOffsetYPercent: number;
  showRings: boolean;
  backdropUrl: string | null;
  backdropFocalPoint: string;
  scrimStrength: number;
  ringColor: string;
}

/**
 * A miniature of the hero, as the campaign being edited would render it.
 *
 * Proportional rather than scaled: everything is sized in container query
 * units, so the same markup is a thumbnail beside the form and a wide strip
 * above it, and the balance between the headline, the garment and the scrim
 * is the balance the storefront will show.
 *
 * It is a still, not the real scene — no WebGL, no float, no orbiting rings.
 * Pulling Three.js into the dashboard to animate a thumbnail would cost
 * every admin page 600KB to decorate one panel, and an admin who wants the
 * real thing has "View store" one click away. The ring colour is drawn flat
 * here, so a theme change is still visible.
 */
export function CampaignPreview({ input }: { input: PreviewInput }) {
  const backdropUrl = input.backdropUrl ?? DEFAULT_HERO_BACKDROP.url;
  const garmentUrl = input.garmentUrl ?? DEFAULT_HERO_GARMENT.url;
  const strength = Math.min(100, Math.max(0, input.scrimStrength)) / 100;
  const scale = Math.min(200, Math.max(40, input.garmentScalePercent));
  const offsetY = Math.min(40, Math.max(-40, input.garmentOffsetYPercent));

  return (
    <div className="@container w-full">
      <div className="relative aspect-[16/8] w-full overflow-hidden rounded-2xl border border-white/10">
        <Image
          src={backdropUrl}
          alt=""
          fill
          sizes="(max-width: 1024px) 100vw, 640px"
          className="object-cover"
          style={{ objectPosition: input.backdropFocalPoint }}
        />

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

        {/* Copy. */}
        <div className="absolute inset-y-0 left-0 flex w-[42%] flex-col justify-center pl-[4cqw]">
          <p
            className="text-caelens-cream/75 text-[1.1cqw] uppercase"
            style={{ letterSpacing: '0.38em' }}
          >
            {input.overline || ' '}
          </p>

          <p className="mt-[1.4cqw] text-[4.4cqw] leading-[0.95] font-semibold tracking-tight text-white">
            {input.headingTop || 'Headline'}
            <br />
            {input.headingBottom || ' '}
          </p>

          <p className="text-caelens-cream/65 mt-[1.4cqw] line-clamp-2 text-[1.35cqw] leading-relaxed">
            {input.subtitle}
          </p>

          <span className="bg-caelens-cream text-caelens-ink rounded-pill mt-[2cqw] w-fit px-[2.2cqw] py-[0.9cqw] text-[1.25cqw] font-medium">
            {input.buttonText || 'Shop Now'}
          </span>
        </div>

        {/* Garment. */}
        <div className="absolute inset-y-0 right-[6%] flex w-[46%] items-center justify-center">
          <div className="relative aspect-square w-full">
            {input.showRings && (
              <>
                <span
                  aria-hidden
                  className="absolute top-[8%] left-1/2 h-[12%] w-[50%] -translate-x-1/2 rounded-[50%] border"
                  style={{ borderColor: input.ringColor }}
                />
                <span
                  aria-hidden
                  className="absolute top-[54%] left-1/2 h-[42%] w-[90%] -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-[50%] border opacity-70"
                  style={{ borderColor: input.ringColor }}
                />
              </>
            )}

            <Image
              src={garmentUrl}
              alt={input.garmentAlt}
              fill
              sizes="(max-width: 1024px) 50vw, 320px"
              className="object-contain"
              style={{
                transform: `translateY(${offsetY}%) scale(${scale / 100})`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

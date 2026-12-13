'use client';

import Link from 'next/link';
import { RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  DEFAULT_HERO_BACKDROP,
  HeroBackdropStack,
  type HeroBackdrop,
} from '@/components/home/hero-backdrop';
import { DEFAULT_HERO_GARMENT, type HeroGarment } from '@/components/home/hero-garment';
import { HeroStage } from '@/components/home/hero-stage';
import { ButtonLink } from '@/components/ui/button';
import { FALLBACK_CAMPAIGN } from '@/features/homepage/campaign-fallback';
import type { ActiveCampaign } from '@/features/homepage/campaign-types';
import { safePath } from '@/lib/safe-path';
import { cn } from '@/lib/utils';
import type { RingTheme } from '@/three/rings/golden-rings';

const TRUST_POINTS = [
  { icon: Truck, label: 'Fast Delivery' },
  { icon: RotateCcw, label: 'Easy Returns' },
  { icon: ShieldCheck, label: 'Secure Payment' },
];

/** The reference design has room for four. More than that crowds the rail. */
const MAX_RAIL_ITEMS = 4;

function toGarment(campaign: ActiveCampaign): HeroGarment {
  const garment = campaign.garment;
  if (!garment) return DEFAULT_HERO_GARMENT;

  return {
    url: garment.imageUrl,
    modelUrl: garment.modelUrl,
    alt: garment.altText,
    // The campaign's theme can switch the rings off for every garment in it;
    // the garment itself switches them off when its artwork already has them
    // baked in. Either is reason enough not to draw them.
    showRings: garment.showRings && campaign.theme.ringEnabled,
    maskEdges: garment.maskEdges,
    scalePercent: garment.scalePercent,
    offsetYPercent: garment.offsetYPercent,
  };
}

function toBackdrop(campaign: ActiveCampaign): HeroBackdrop {
  const backdrop = campaign.backdrop;
  if (!backdrop) return DEFAULT_HERO_BACKDROP;

  return {
    url: backdrop.imageUrl,
    focalPoint: backdrop.focalPoint,
    scrimStrength: backdrop.scrimStrength,
    alt: backdrop.altText,
  };
}

function toRingTheme(campaign: ActiveCampaign): RingTheme {
  return {
    color: campaign.theme.ringColor,
    speed: campaign.theme.ringSpeed,
    intensity: 1,
  };
}

interface HeroProps {
  /**
   * The campaigns the Homepage Experience Manager has live, the one the
   * selection engine chose first. The bundled fallback is used when the API
   * has nothing to show.
   */
  campaigns?: ActiveCampaign[];
}

/**
 * The hero.
 *
 * Everything a visitor sees here is campaign data (PRD §9, §12): the copy,
 * the call to action, the photograph behind it, the garment in the middle
 * and the colour of the rings around it. The rail on the left switches
 * between the live campaigns, and that switch is the only thing that drives
 * the 3D transition — the scene, its camera, lights and rings are mounted
 * once and stay mounted through every change.
 */
export function Hero({ campaigns }: HeroProps) {
  const rail = useMemo(() => {
    const usable = (campaigns ?? []).filter((campaign) => campaign.garment !== null);
    return (usable.length > 0 ? usable : [FALLBACK_CAMPAIGN]).slice(0, MAX_RAIL_ITEMS);
  }, [campaigns]);

  const [activeSlide, setActiveSlide] = useState(0);

  // A revalidation can shorten the rail under a visitor who has clicked
  // along it, so the index is never trusted on its own.
  const active = rail[activeSlide] ?? rail[0]!;
  const activeIndex = rail.indexOf(active);

  const backdrops = useMemo(() => rail.map(toBackdrop), [rail]);

  // Identity of the garment, for the transition controller. Two campaigns
  // can share a garment asset, so the campaign id alone is not enough to
  // tell the controller whether the picture actually has to change.
  const garmentKey = `${active.campaignId ?? 'fallback'}:${active.garment?.imageUrl ?? ''}`;

  return (
    <>
      {/* theme-dark: the rest of the site is white, but this section is a
          photograph with white type over it, and keeps the dark palette. */}
      <section className="theme-dark relative mt-[var(--header-h)] flex min-h-[640px] w-full overflow-hidden lg:h-[calc(100svh-var(--header-h))] lg:min-h-[600px]">
        <div className="absolute inset-0 animate-[settle_2.2s_cubic-bezier(0.16,1,0.3,1)_both]">
          <HeroBackdropStack backdrops={backdrops} activeIndex={activeIndex} />
        </div>

        <div className="relative z-10 mx-auto grid w-full max-w-[1600px] grid-cols-1 content-end gap-2 px-5 pt-6 pb-20 lg:grid-cols-12 lg:content-stretch lg:items-end lg:gap-6 lg:px-12 lg:pt-10">
          {/* Garment. First on a phone, to the right on a desk. */}
          <div className="order-1 flex min-w-0 items-center justify-center self-center lg:order-2 lg:col-span-6">
            <div className="w-full max-w-[min(340px,40svh)] lg:max-w-[min(620px,68svh)]">
              <HeroStage
                garmentKey={garmentKey}
                garment={toGarment(active)}
                ringTheme={toRingTheme(active)}
                lightIntensity={active.theme.lightIntensity}
              />
            </div>
          </div>

          {/* Copy. Keyed on the campaign so a change replays the entrance
              rather than snapping the words to new ones. */}
          <div key={garmentKey} className="order-2 lg:order-1 lg:col-span-6">
            <p className="eyebrow animate-copy-in text-white">{active.overline}</p>

            <h1 className="mt-4 text-[13vw] leading-[1.02] text-white sm:text-7xl lg:text-[80px] xl:text-[104px]">
              <HeadingLine delay="120ms">{active.headingTop}</HeadingLine>
              <HeadingLine delay="240ms">{active.headingBottom}</HeadingLine>
            </h1>

            <div className="animate-copy-in">
              <p className="text-caelens-cream/80 mt-5 max-w-sm text-sm leading-relaxed lg:text-base">
                {active.subtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
                <ButtonLink href={safePath(active.buttonUrl)} className="min-w-44">
                  {active.buttonText || 'Shop Now'}
                </ButtonLink>
                <Link href="/lookbook" className="eyebrow link-rule text-white">
                  View Lookbook
                </Link>
              </div>
            </div>
          </div>
        </div>

        {active.product && (
          <Link
            href={`/products/${active.product.slug}`}
            className="eyebrow link-rule absolute right-12 bottom-7 z-20 hidden text-white lg:block"
          >
            {active.product.name}
          </Link>
        )}

        {/* Campaign rail. Hidden with a single campaign: a rail of one is a
            control that does nothing. */}
        {rail.length > 1 && (
          <div className="absolute bottom-6 left-5 z-20 flex gap-5 lg:left-1/2 lg:-translate-x-1/2">
            {rail.map((campaign, index) => (
              <button
                key={campaign.campaignId ?? `campaign-${index}`}
                type="button"
                onClick={() => setActiveSlide(index)}
                aria-label={`Show campaign ${index + 1}: ${campaign.headingTop} ${campaign.headingBottom}`}
                aria-current={index === activeIndex}
                className={cn(
                  'border-b py-1 text-[11px] tracking-[0.2em] transition-colors',
                  index === activeIndex
                    ? 'border-white text-white'
                    : 'text-caelens-cream/55 hover:text-caelens-cream border-transparent',
                )}
              >
                {String(index + 1).padStart(2, '0')}
              </button>
            ))}
          </div>
        )}
      </section>

      <ul className="border-caelens-line flex flex-wrap items-center justify-center gap-x-10 gap-y-3 border-b px-5 py-5">
        {TRUST_POINTS.map(({ icon: Icon, label }) => (
          <li key={label} className="eyebrow text-caelens-ink flex items-center gap-2.5">
            <Icon className="size-4" strokeWidth={1.2} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
    </>
  );
}

/** One line of the headline, rising out of its own mask. */
function HeadingLine({ children, delay }: { children: string; delay: string }) {
  return (
    <span className="-mb-[0.1em] block overflow-hidden pb-[0.1em]">
      <span
        className="block animate-[rise_1.1s_cubic-bezier(0.16,1,0.3,1)_both]"
        style={{ animationDelay: delay }}
      >
        {children}
      </span>
    </span>
  );
}

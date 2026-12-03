'use client';

import Link from 'next/link';
import { ArrowRight, ChevronsDown, Play, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  DEFAULT_HERO_BACKDROP,
  HeroBackdropStack,
  type HeroBackdrop,
} from '@/components/home/hero-backdrop';
import { DEFAULT_HERO_GARMENT, type HeroGarment } from '@/components/home/hero-garment';
import { HeroStage } from '@/components/home/hero-stage';
import { ButtonLink } from '@/components/ui/button';
import { HERO_SWATCHES } from '@/data/storefront-placeholders';
import { FALLBACK_CAMPAIGN } from '@/features/homepage/campaign-fallback';
import type { ActiveCampaign } from '@/features/homepage/campaign-types';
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

/**
 * The API constrains a campaign button to a site-relative path, and this
 * checks it again before it reaches an `href`. A storefront should not take
 * an upstream response's word for what is safe to navigate to — `javascript:`
 * in an href is script execution, and the cost of being sure is one regex.
 */
function safePath(url: string, fallback = '/shop'): string {
  return /^\/(?!\/)[^\s]*$/.test(url) ? url : fallback;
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
  const [activeSwatch, setActiveSwatch] = useState(0);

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
    // theme-dark: the rest of the site is off-white, but this section is a
    // photograph with white type over it, and keeps the dark palette.
    <section className="theme-dark relative min-h-[760px] w-full overflow-hidden lg:h-[86vh] lg:min-h-[700px]">
      <HeroBackdropStack backdrops={backdrops} activeIndex={activeIndex} />

      {/* Slide counter rail. Hidden with a single campaign: a rail of one is
          a control that does nothing. */}
      {rail.length > 1 && (
        <div className="absolute top-1/2 left-6 z-20 hidden -translate-y-1/2 flex-col gap-4 lg:flex">
          {rail.map((campaign, index) => (
            <button
              key={campaign.campaignId ?? `campaign-${index}`}
              type="button"
              onClick={() => setActiveSlide(index)}
              aria-label={`Show campaign ${index + 1}: ${campaign.headingTop} ${campaign.headingBottom}`}
              aria-current={index === activeIndex}
              className={cn(
                'flex items-center gap-2 font-mono text-xs transition-colors',
                index === activeIndex
                  ? 'text-white'
                  : 'text-caelens-cream/35 hover:text-caelens-cream/70',
              )}
            >
              {String(index + 1).padStart(2, '0')}
              <span
                className={cn(
                  'h-px bg-current transition-all duration-300',
                  index === activeIndex ? 'w-5' : 'w-0',
                )}
              />
            </button>
          ))}
        </div>
      )}

      <div className="relative z-10 mx-auto grid h-full w-full max-w-[1600px] grid-cols-1 items-center gap-10 px-6 pt-32 pb-44 lg:grid-cols-12 lg:gap-6 lg:px-20 lg:pt-28 lg:pb-40">
        {/* Copy. Keyed on the campaign so a change replays the entrance
            rather than snapping the words to new ones. */}
        <div key={garmentKey} className="animate-copy-in lg:col-span-4">
          <p className="text-caelens-cream/75 text-[11px] tracking-[0.38em] uppercase">
            {active.overline}
          </p>

          <h1 className="mt-5 text-5xl leading-[0.95] font-semibold tracking-tight text-white sm:text-6xl lg:text-[52px] xl:text-[68px] 2xl:text-[84px]">
            {active.headingTop}
            <br />
            {active.headingBottom}
          </h1>

          <p className="text-caelens-cream/65 mt-6 max-w-xs text-base leading-relaxed">
            {active.subtitle}
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <ButtonLink href={safePath(active.buttonUrl)} className="group pr-5 pl-7">
              {active.buttonText || 'Shop Now'}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </ButtonLink>

            <ButtonLink href="/lookbook" variant="outline" className="pr-6 pl-5">
              <Play className="size-3.5 fill-current" />
              Watch Lookbook
            </ButtonLink>
          </div>

          <ul className="mt-12 flex flex-wrap items-center gap-x-7 gap-y-3">
            {TRUST_POINTS.map(({ icon: Icon, label }) => (
              <li key={label} className="text-caelens-cream/60 flex items-center gap-2 text-xs">
                <Icon className="text-caelens-cream/45 size-4" strokeWidth={1.5} aria-hidden />
                {label}
              </li>
            ))}
          </ul>
        </div>

        {/* Garment, with its colourways alongside. */}
        <div className="flex items-center gap-5 lg:col-span-5">
          <div className="min-w-0 flex-1">
            <HeroStage
              garmentKey={garmentKey}
              garment={toGarment(active)}
              ringTheme={toRingTheme(active)}
              lightIntensity={active.theme.lightIntensity}
            />
          </div>

          <div className="flex shrink-0 flex-col gap-4" role="radiogroup" aria-label="Colourway">
            {HERO_SWATCHES.map((swatch, index) => (
              <button
                key={swatch.id}
                type="button"
                role="radio"
                aria-checked={index === activeSwatch}
                aria-label={swatch.label}
                onClick={() => setActiveSwatch(index)}
                className={cn(
                  'size-6 rounded-full transition-all duration-300',
                  index === activeSwatch
                    ? 'ring-caelens-cream ring-2 ring-offset-4 ring-offset-[#171411]'
                    : 'opacity-70 hover:opacity-100',
                )}
                style={{ backgroundColor: swatch.hex }}
              />
            ))}
          </div>
        </div>

        {/* Collection card. */}
        <div className="flex justify-center lg:col-span-3 lg:justify-end">
          <CollectionCard product={active.product} overline={active.overline} />
        </div>
      </div>

      {/* Scroll cue. */}
      <Link
        href="#new-arrivals"
        className="text-caelens-cream/55 hover:text-caelens-cream absolute bottom-[136px] left-1/2 z-20 hidden -translate-x-1/2 flex-col items-center gap-1.5 transition-colors lg:flex"
      >
        <span className="flex h-6 w-4 items-start justify-center rounded-full border border-current pt-1">
          <span className="animate-scroll-cue block h-1 w-px bg-current" />
        </span>
        <span className="text-[10px] tracking-wide">Scroll to Explore</span>
        <ChevronsDown className="animate-scroll-cue size-3.5" aria-hidden />
      </Link>
    </section>
  );
}

/**
 * The card beside the garment.
 *
 * Points at the campaign's product when it has one, so the card is a real
 * route into the catalogue rather than decoration; otherwise it falls back
 * to the shop.
 */
function CollectionCard({
  product,
  overline,
}: {
  product: ActiveCampaign['product'];
  overline: string;
}) {
  const title = product?.name ?? 'Overshirt Collection';
  const href = product ? `/products/${product.slug}` : '/shop';

  return (
    <article className="w-full max-w-[230px] shrink-0 overflow-hidden rounded-2xl border border-white/12 bg-white/8 p-4 backdrop-blur-xl lg:mt-6">
      <h2 className="line-clamp-2 text-lg leading-snug font-medium text-white">{title}</h2>
      <p className="text-caelens-cream/55 mt-1 text-xs">{overline}</p>

      <div className="mt-4 flex items-end gap-3">
        <Link
          href={href}
          aria-label={product ? `View ${product.name}` : 'Browse the shop'}
          className="text-caelens-cream hover:border-caelens-gold hover:bg-caelens-gold hover:text-caelens-bg flex size-9 shrink-0 items-center justify-center rounded-full border border-white/25 transition-colors"
        >
          <ArrowRight className="size-4" />
        </Link>

        {/* Collection film thumbnail. Swap the gradient for the poster frame
            once the lookbook video exists. */}
        <div className="relative h-20 flex-1 overflow-hidden rounded-xl">
          <div className="absolute inset-0 bg-[linear-gradient(135deg,#ad8f6b,#6b5540)]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.25),transparent_55%)]" />
          <button
            type="button"
            aria-label="Play the collection film"
            className="text-caelens-ink absolute inset-0 m-auto flex size-9 items-center justify-center rounded-full bg-white/90 transition-transform hover:scale-110"
          >
            <Play className="size-3.5 fill-current" />
          </button>
        </div>
      </div>
    </article>
  );
}

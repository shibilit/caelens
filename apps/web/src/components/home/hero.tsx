'use client';

import Link from 'next/link';
import { ArrowRight, ChevronsDown, Play, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { useState } from 'react';

import { HeroGarment } from '@/components/home/hero-garment';
import { ButtonLink } from '@/components/ui/button';
import { HERO_SLIDES, HERO_SWATCHES } from '@/data/storefront-placeholders';
import { cn } from '@/lib/utils';

const TRUST_POINTS = [
  { icon: Truck, label: 'Fast Delivery' },
  { icon: RotateCcw, label: 'Easy Returns' },
  { icon: ShieldCheck, label: 'Secure Payment' },
];

export function Hero() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [activeSwatch, setActiveSwatch] = useState(0);

  const slide = HERO_SLIDES[activeSlide] ?? HERO_SLIDES[0]!;

  return (
    <section className="relative min-h-[860px] w-full overflow-hidden lg:h-dvh">
      {/* Backdrop. A styled stand-in for the campaign photography that will sit
          behind the 3D canvas from M4. */}
      <div aria-hidden className="absolute inset-0">
        <div className="absolute inset-0 bg-[#13100e]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_72%_18%,rgba(190,140,95,0.30),transparent_62%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_50%_at_12%_82%,rgba(96,110,80,0.20),transparent_60%)]" />
        {/* Vignette: dark at the edges, open in the middle so the garment reads. */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_62%_62%_at_50%_46%,transparent_38%,rgba(0,0,0,0.55)_100%)]" />
        <div className="from-caelens-bg absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t to-transparent" />
      </div>

      {/* Slide counter rail. */}
      <div className="absolute top-1/2 left-6 z-20 hidden -translate-y-1/2 flex-col gap-4 lg:flex">
        {HERO_SLIDES.map((item, index) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveSlide(index)}
            aria-label={`Show campaign ${index + 1}: ${item.headingTop} ${item.headingBottom}`}
            aria-current={index === activeSlide}
            className={cn(
              'flex items-center gap-2 font-mono text-xs transition-colors',
              index === activeSlide
                ? 'text-white'
                : 'text-caelens-cream/35 hover:text-caelens-cream/70',
            )}
          >
            {String(index + 1).padStart(2, '0')}
            <span
              className={cn(
                'h-px bg-current transition-all duration-300',
                index === activeSlide ? 'w-5' : 'w-0',
              )}
            />
          </button>
        ))}
      </div>

      <div className="relative z-10 mx-auto grid h-full w-full max-w-[1600px] grid-cols-1 items-center gap-10 px-6 pt-32 pb-44 lg:grid-cols-12 lg:gap-6 lg:px-20 lg:pt-28 lg:pb-40">
        {/* Copy. */}
        <div className="lg:col-span-4">
          <p className="text-caelens-cream/75 text-[11px] tracking-[0.38em] uppercase">
            {slide.overline}
          </p>

          <h1 className="mt-5 text-5xl leading-[0.95] font-semibold tracking-tight text-white sm:text-6xl lg:text-[52px] xl:text-[68px] 2xl:text-[84px]">
            {slide.headingTop}
            <br />
            {slide.headingBottom}
          </h1>

          <p className="text-caelens-cream/65 mt-6 max-w-xs text-base leading-relaxed">
            {slide.subtitle}
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <ButtonLink href="/shop" className="group pr-5 pl-7">
              Shop Now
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
            <HeroGarment alt={`${slide.productName} in ${slide.colorName}`} />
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
          <CollectionCard />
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

function CollectionCard() {
  return (
    <article className="w-full max-w-[230px] shrink-0 overflow-hidden rounded-2xl border border-white/12 bg-white/8 p-4 backdrop-blur-xl lg:mt-6">
      <h2 className="text-lg leading-snug font-medium text-white">
        Overshirt
        <br />
        Collection
      </h2>
      <p className="text-caelens-cream/55 mt-1 text-xs">New Season</p>

      <div className="mt-4 flex items-end gap-3">
        <Link
          href="/collections/overshirts"
          aria-label="Browse the overshirt collection"
          className="text-caelens-cream hover:border-caelens-gold hover:bg-caelens-gold hover:text-caelens-ink flex size-9 shrink-0 items-center justify-center rounded-full border border-white/25 transition-colors"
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

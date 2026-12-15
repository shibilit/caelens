'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { FALLBACK_CAMPAIGN } from '@/features/homepage/campaign-fallback';
import type { ActiveCampaign } from '@/features/homepage/campaign-types';
import type { BannerPhoto } from '@/features/homepage/get-banner';
import { safePath } from '@/lib/safe-path';
import { cn } from '@/lib/utils';

/** More than this crowds the rail. */
const MAX_RAIL_ITEMS = 4;

/**
 * The banner film. To use your own, replace these files with MP4s without
 * sound, and their first frames: a wide one, and a tall one for upright screens.
 */
const FILM = {
  wide: { video: '/videos/hero.mp4', still: '/videos/hero-poster.jpg' },
  tall: { video: '/videos/hero-phone.mp4', still: '/videos/hero-phone-poster.jpg' },
};
const UPRIGHT = '(orientation: portrait)';

/**
 * The hero: a fashion film across the screen, the campaign's words under it.
 *
 * The headline, line under it and button come from the Homepage Experience
 * Manager; the rail switches between the live campaigns. The film is muted
 * and can be paused, and does not start by itself for anyone who has asked
 * their system for less motion.
 */
export function Hero({
  campaigns,
  photos = [],
}: {
  campaigns?: ActiveCampaign[];
  /** The owner's own photographs, left to right. With none, the film plays. */
  photos?: BannerPhoto[];
}) {
  const rail = (campaigns?.length ? campaigns : [FALLBACK_CAMPAIGN]).slice(0, MAX_RAIL_ITEMS);
  const [activeSlide, setActiveSlide] = useState(0);
  const [playing, setPlaying] = useState(false);
  const film = useRef<HTMLVideoElement>(null);

  // A revalidation can shorten the rail under a visitor who has clicked
  // along it, so the index is never trusted on its own.
  const active = rail[activeSlide] ?? rail[0]!;
  const activeIndex = rail.indexOf(active);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // A browser may refuse (data saver, low power); the still frame stays.
    film.current?.play().catch(() => {});
  }, []);

  // A video picks its source only when it loads. When the screen turns between
  // upright and wide, it has to be asked to pick again.
  useEffect(() => {
    const upright = window.matchMedia(UPRIGHT);
    const reload = () => {
      const video = film.current;
      if (!video) return;
      const wasPlaying = !video.paused;
      video.load();
      setPlaying(false);
      if (wasPlaying) video.play().catch(() => {});
    };

    upright.addEventListener('change', reload);
    return () => upright.removeEventListener('change', reload);
  }, []);

  function toggle() {
    const video = film.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  return (
    <section
      aria-labelledby="hero-heading"
      className="mt-[var(--header-h)] flex h-[calc(100svh-var(--header-h))] min-h-[560px] w-full flex-col"
    >
      <div className="bg-caelens-surface relative min-h-0 flex-1 overflow-hidden">
        {photos.length > 0 ? (
          // Side by side, as many as were uploaded; a gap of surface between them.
          <div
            className="absolute inset-0 grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${photos.length}, minmax(0, 1fr))` }}
          >
            {photos.map((photo, index) => (
              <div key={photo.position} className="relative overflow-hidden">
                <Image
                  src={photo.imageUrl}
                  alt={photo.altText}
                  fill
                  priority={index === 0}
                  sizes={`${Math.round(100 / photos.length)}vw`}
                  className="object-cover object-[50%_20%]"
                />
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* The still shows until the film has loaded, and stays if it is not played. */}
            <picture>
              <source media={UPRIGHT} srcSet={FILM.tall.still} />
              <img
                src={FILM.wide.still}
                alt=""
                fetchPriority="high"
                className="absolute inset-0 size-full object-cover object-[50%_20%] portrait:object-[50%_10%]"
              />
            </picture>
            <video
              ref={film}
              muted
              loop
              playsInline
              preload="metadata"
              aria-hidden
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              className="absolute inset-0 size-full object-cover object-[50%_20%] portrait:object-[50%_10%]"
            >
              <source media={UPRIGHT} src={FILM.tall.video} type="video/mp4" />
              <source src={FILM.wide.video} type="video/mp4" />
            </video>

            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? 'Pause the film' : 'Play the film'}
              className="bg-caelens-bg/80 text-caelens-ink hover:bg-caelens-bg absolute right-3 bottom-3 flex size-9 items-center justify-center transition-colors lg:right-12 lg:bottom-5"
            >
              {playing ? (
                <Pause className="size-3.5" strokeWidth={1.4} />
              ) : (
                <Play className="size-3.5" strokeWidth={1.4} />
              )}
            </button>
          </>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 py-6 lg:flex-row lg:items-end lg:justify-between lg:gap-10 lg:px-12 lg:py-7">
        {/* Keyed on the campaign so a change replays the entrance. */}
        <div key={active.campaignId ?? 'fallback'}>
          <p className="eyebrow text-caelens-muted animate-copy-in">{active.overline}</p>

          <h1
            id="hero-heading"
            className="mt-2 flex flex-wrap gap-x-[0.3em] text-3xl leading-[1.1] uppercase lg:text-[44px]"
          >
            <HeadingLine delay="120ms">{active.headingTop}</HeadingLine>
            <HeadingLine delay="220ms">{active.headingBottom}</HeadingLine>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 lg:pb-1.5">
          <Link href={safePath(active.buttonUrl)} className="eyebrow link-rule">
            {active.buttonText || 'Shop Now'}
          </Link>
          <Link href="/lookbook" className="eyebrow link-rule">
            View Lookbook
          </Link>

          {/* Hidden with a single campaign: a rail of one does nothing. */}
          {rail.length > 1 && (
            <div className="ml-auto flex gap-4 lg:ml-6">
              {rail.map((campaign, index) => (
                <button
                  key={campaign.campaignId ?? `campaign-${index}`}
                  type="button"
                  onClick={() => setActiveSlide(index)}
                  aria-label={`Show campaign ${index + 1}: ${campaign.headingTop} ${campaign.headingBottom}`}
                  aria-current={index === activeIndex}
                  className={cn(
                    'border-b py-1 text-[11px] tracking-[0.2em] transition-opacity',
                    index === activeIndex
                      ? 'border-current'
                      : 'border-transparent opacity-50 hover:opacity-100',
                  )}
                >
                  {String(index + 1).padStart(2, '0')}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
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

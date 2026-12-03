import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { SOFT_EDGE_MASK } from '@/components/home/hero-garment';
import { ButtonLink } from '@/components/ui/button';
import type { ActiveCampaign } from '@/features/homepage/campaign-types';
import { getHeroCampaigns } from '@/features/homepage/get-campaigns';
import { safePath } from '@/lib/safe-path';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Lookbook',
  description: 'The current CAELENS campaigns: how the pieces are meant to be worn.',
  alternates: { canonical: '/lookbook' },
};

/** In step with the homepage: a campaign published in the dashboard shows here too. */
export const revalidate = 60;

/**
 * Where a look's button goes: the campaign's own product when it names one,
 * otherwise the campaign's button link, checked like the hero checks it.
 */
function lookLink(campaign: ActiveCampaign): { href: string; label: string } {
  if (campaign.product) {
    return {
      href: `/products/${campaign.product.slug}`,
      label: `Shop the ${campaign.product.name}`,
    };
  }
  return { href: safePath(campaign.buttonUrl), label: campaign.buttonText || 'Shop the look' };
}

/**
 * The lookbook.
 *
 * Built from the same campaigns as the homepage hero, so the dashboard's
 * Homepage Experience Manager is the one place this is edited: each live
 * campaign is a look, with its backdrop, its garment and its words. Coffee
 * throughout, like the hero — it is the brand speaking, not a list to shop.
 */
export default async function LookbookPage() {
  const campaigns = await getHeroCampaigns();
  const looks = campaigns.filter((campaign) => campaign.garment !== null);

  return (
    <main className="theme-dark bg-caelens-bg text-caelens-cream min-h-dvh pt-32">
      <header className="mx-auto w-full max-w-[1600px] px-6 pb-16 lg:px-20">
        <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Lookbook</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-white lg:text-6xl">
          How it&apos;s meant to be worn
        </h1>
        <p className="text-caelens-cream/60 mt-5 max-w-xl text-base leading-relaxed">
          {looks.length === 1
            ? 'The current campaign, and the piece at the centre of it.'
            : `${looks.length} looks from the current campaigns, and the pieces at the centre of them.`}
        </p>
      </header>

      <ol>
        {looks.map((campaign, index) => (
          <li key={campaign.campaignId ?? `look-${index}`}>
            <Look campaign={campaign} index={index} />
          </li>
        ))}
      </ol>

      <section className="mx-auto w-full max-w-[1600px] px-6 py-24 text-center lg:px-20">
        <h2 className="text-2xl font-semibold tracking-tight text-white lg:text-3xl">
          See everything in the range
        </h2>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <ButtonLink href="/collections" className="group pr-5 pl-7">
            Browse collections
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </ButtonLink>
          <ButtonLink href="/shop" variant="outline" className="px-6">
            Shop all
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}

function Look({ campaign, index }: { campaign: ActiveCampaign; index: number }) {
  const garment = campaign.garment!;
  const backdrop = campaign.backdrop;
  const link = lookLink(campaign);
  // Alternate sides, so a run of looks reads as a spread, not a list.
  const flipped = index % 2 === 1;
  // The campaign's own scrim strength, so its copy reads as well here as in the hero.
  const scrim = Math.min(100, Math.max(0, backdrop?.scrimStrength ?? 70)) / 100;

  return (
    <article className="relative isolate overflow-hidden border-t border-white/8">
      {backdrop && (
        <>
          <Image
            src={backdrop.imageUrl}
            alt=""
            fill
            sizes="100vw"
            className="-z-20 object-cover"
            style={{ objectPosition: backdrop.focalPoint }}
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10"
            style={{
              background: `linear-gradient(${flipped ? 270 : 90}deg, rgba(23,20,17,${scrim}) 0%, rgba(23,20,17,${scrim * 0.55}) 60%, rgba(23,20,17,${scrim * 0.35}) 100%)`,
            }}
          />
        </>
      )}

      <div className="mx-auto grid w-full max-w-[1600px] items-center gap-10 px-6 py-20 lg:min-h-[78vh] lg:grid-cols-2 lg:gap-16 lg:px-20">
        <div className={cn('max-w-md', flipped && 'lg:order-2 lg:justify-self-end')}>
          <p className="text-caelens-cream/55 font-mono text-xs">
            Look {String(index + 1).padStart(2, '0')}
          </p>
          <p className="text-caelens-cream/75 mt-6 text-[11px] tracking-[0.38em] uppercase">
            {campaign.overline}
          </p>
          <h2 className="mt-4 text-4xl leading-[0.95] font-semibold tracking-tight text-white lg:text-6xl">
            {campaign.headingTop}
            <br />
            {campaign.headingBottom}
          </h2>
          {campaign.subtitle && (
            <p className="text-caelens-cream/65 mt-6 text-base leading-relaxed">
              {campaign.subtitle}
            </p>
          )}
          <Link
            href={link.href}
            className="group text-caelens-cream hover:text-caelens-gold mt-8 inline-flex items-center gap-2 text-sm font-medium transition-colors"
          >
            {link.label}
            <ArrowRight
              className="size-4 transition-transform group-hover:translate-x-1"
              aria-hidden
            />
          </Link>
        </div>

        <div
          className={cn('relative mx-auto aspect-square w-full max-w-xl', flipped && 'lg:order-1')}
        >
          <Image
            src={garment.imageUrl}
            alt={garment.altText}
            fill
            sizes="(max-width: 1024px) 90vw, 45vw"
            className="object-contain drop-shadow-[0_30px_40px_rgba(0,0,0,0.45)]"
            // The campaign's "soften edges" switch, honoured as the hero honours it.
            style={
              garment.maskEdges
                ? { maskImage: SOFT_EDGE_MASK, WebkitMaskImage: SOFT_EDGE_MASK }
                : undefined
            }
            priority={index === 0}
          />
        </div>
      </div>
    </article>
  );
}

import type { Metadata } from 'next';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

import { ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Lookbook',
  description: 'A closer look at the cloth, stitch and finish behind CAELENS menswear.',
  alternates: { canonical: '/lookbook' },
};

interface Picture {
  file: string;
  alt: string;
  caption: string;
}

const PICTURES = {
  denim: {
    file: 'denim-stitch',
    alt: 'Gold stitching on the pocket of dark denim jeans',
    caption: 'Contrast stitching on dark denim',
  },
  cutting: {
    file: 'cutting-table',
    alt: 'Scissors and loose threads on cut pieces of denim and canvas',
    caption: 'Cloth and thread on the cutting table',
  },
  hem: {
    file: 'hem',
    alt: 'Hands guiding a folded hem under a sewing machine',
    caption: 'Turning a hem at the machine',
  },
  button: {
    file: 'button',
    alt: 'A needle passing through a wooden button on dark cloth',
    caption: 'A button, sewn by hand',
  },
  stack: {
    file: 'folded-stack',
    alt: 'A stack of folded clothes in neutral shades',
    caption: 'Everyday layers, folded',
  },
  packaging: {
    file: 'packaging',
    alt: 'A folded black shirt with a CAELENS tag beside its box',
    caption: 'Folded, tagged and boxed',
  },
} satisfies Record<string, Picture>;

/**
 * The lookbook: how the clothes are made, told in close-up pictures with a
 * few quiet lines between them.
 */
export default function LookbookPage() {
  return (
    <main className="bg-caelens-bg min-h-dvh pt-[calc(var(--header-h)+4rem)]">
      <header className="mx-auto w-full max-w-[1600px] px-5 pb-16 text-center lg:px-12 lg:pb-24">
        <p className="eyebrow text-caelens-muted">Lookbook</p>
        <h1 className="caps mt-5 text-3xl font-light tracking-[0.08em] uppercase lg:text-5xl">
          Made with care
        </h1>
        <p className="text-caelens-muted mx-auto mt-5 max-w-md text-sm leading-relaxed">
          A closer look at cloth, stitch and finish.
        </p>
      </header>

      <div className="mx-auto w-full max-w-[1600px] px-5 lg:px-12">
        <div className="grid gap-x-6 gap-y-12 md:grid-cols-2">
          <Plate picture={PICTURES.denim} priority />
          <Plate picture={PICTURES.cutting} priority />
        </div>

        <Quote>Good clothes are not loud. They are simply well made.</Quote>

        <div className="grid items-center gap-x-6 gap-y-16 md:grid-cols-12">
          <Plate picture={PICTURES.hem} className="md:col-span-7" />
          <div className="md:col-span-5 md:px-8">
            <Line>Every seam has a job to do.</Line>
            <Plate picture={PICTURES.button} className="mx-auto mt-12 max-w-[340px]" />
          </div>
        </div>

        <div className="mt-24 grid items-center gap-x-6 gap-y-16 md:grid-cols-12 lg:mt-32">
          <div className="text-center md:col-span-5 md:px-8">
            <Line>Fewer pieces, worn far more often.</Line>
          </div>
          <Plate picture={PICTURES.stack} className="md:col-span-7" />
        </div>

        <Quote>The details you notice on the tenth wear, not the first.</Quote>

        <Plate picture={PICTURES.packaging} shape="aspect-[3/2]" sizes="100vw" />
      </div>

      <section className="mx-auto w-full max-w-[1600px] px-5 py-24 text-center lg:px-12">
        <h2 className="caps text-2xl font-light tracking-[0.08em] uppercase">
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

function Plate({
  picture,
  shape = 'aspect-[4/5]',
  sizes = '(max-width: 768px) 100vw, 50vw',
  priority = false,
  className,
}: {
  picture: Picture;
  shape?: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <figure className={cn('w-full', className)}>
      <div className={cn('bg-caelens-line relative overflow-hidden', shape)}>
        <Image
          src={`/images/lookbook/${picture.file}.jpg`}
          alt={picture.alt}
          fill
          sizes={sizes}
          priority={priority}
          className="object-cover"
        />
      </div>
      <figcaption className="text-caelens-muted mt-3 text-xs">{picture.caption}</figcaption>
    </figure>
  );
}

/** A line of its own, set large in the light display face. */
function Line({ children }: { children: string }) {
  return (
    <p className="font-display text-center text-2xl leading-snug font-light text-balance lg:text-[34px]">
      {children}
    </p>
  );
}

function Quote({ children }: { children: string }) {
  return (
    <div className="mx-auto max-w-2xl py-24 lg:py-32">
      <Line>{children}</Line>
    </div>
  );
}

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { CollectionCard } from '@/components/catalogue/collection-card';
import type { CollectionPreview } from '@/features/catalogue/collection-preview';

/**
 * The first few collections, in the dashboard's order, drawn from what is in
 * them. Renders nothing when there are none, rather than an empty row.
 */
export function FeaturedCollections({ collections }: { collections: CollectionPreview[] }) {
  if (collections.length === 0) return null;

  return (
    <section
      id="collections"
      aria-labelledby="collections-heading"
      className="bg-caelens-light text-caelens-ink border-caelens-ink/8 relative z-10 border-t pt-20 pb-24"
    >
      <div className="mx-auto w-full max-w-[1600px] px-6 lg:px-20">
        <header className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2
              id="collections-heading"
              className="text-4xl font-semibold tracking-tight lg:text-5xl"
            >
              Collections
            </h2>
            <p className="text-caelens-ink/55 mt-3 text-sm">Every piece, by what it is.</p>
          </div>

          <div className="flex items-center gap-6 text-sm font-medium">
            <Link href="/lookbook" className="underline-offset-4 hover:underline">
              Lookbook
            </Link>
            <Link
              href="/collections"
              className="group inline-flex items-center gap-2 underline-offset-4 hover:underline"
            >
              All collections
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </header>

        <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {collections.map(({ category, pieces }) => (
            <li key={category.id}>
              <CollectionCard category={category} pieces={pieces} heading="h3" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

import Link from 'next/link';

import { CollectionCard } from '@/components/catalogue/collection-card';
import { Reveal } from '@/components/motion/reveal';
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
      className="border-caelens-line border-t py-16 lg:py-24"
    >
      <div className="mx-auto w-full max-w-[1600px] px-3 lg:px-12">
        <header className="mb-10 flex flex-wrap items-end justify-between gap-6 px-2 lg:mb-14 lg:px-0">
          <div>
            <h2 id="collections-heading" className="text-3xl lg:text-5xl">
              Collections
            </h2>
            <p className="text-caelens-muted mt-3 text-sm">Every piece, by what it is.</p>
          </div>

          <div className="flex items-center gap-8">
            <Link href="/lookbook" className="eyebrow link-rule">
              Lookbook
            </Link>
            <Link href="/collections" className="eyebrow link-rule">
              All collections
            </Link>
          </div>
        </header>

        <Reveal variant="image">
          <ul className="grid grid-cols-2 gap-x-1 gap-y-10 xl:grid-cols-4">
            {collections.map(({ category, pieces }) => (
              <li key={category.id}>
                <CollectionCard category={category} pieces={pieces} heading="h3" />
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

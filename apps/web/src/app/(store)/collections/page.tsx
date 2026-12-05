import type { Metadata } from 'next';
import Link from 'next/link';

import { CollectionCard } from '@/components/catalogue/collection-card';
import { fetchCategories } from '@/features/catalogue/api';
import { previewCollection } from '@/features/catalogue/collection-preview';

export const metadata: Metadata = {
  title: 'Collections',
  description: 'Shirts, T-shirts, trousers and hoodies from CAELENS, by collection.',
  alternates: { canonical: '/collections' },
};

export default async function CollectionsPage() {
  const categories = await fetchCategories();
  const collections = await Promise.all(
    categories.filter((category) => category.isActive).map(previewCollection),
  );

  return (
    <main className="bg-caelens-light text-caelens-ink min-h-dvh pt-32 pb-24">
      <div className="mx-auto w-full max-w-[1600px] px-6 lg:px-20">
        <header className="mb-14 max-w-2xl">
          <p className="text-caelens-ink/45 text-[11px] tracking-[0.38em] uppercase">Collections</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight lg:text-5xl">
            Shop by collection
          </h1>
          <p className="text-caelens-ink/60 mt-4 text-base leading-relaxed">
            Every piece, sorted by what it is. Open a collection to filter by colour and size.
          </p>
        </header>

        {collections.length === 0 ? (
          <p className="text-caelens-ink/60 text-sm">
            The collections aren&apos;t available right now. Please try again shortly, or{' '}
            <Link href="/shop" className="underline underline-offset-4">
              browse the whole shop
            </Link>
            .
          </p>
        ) : (
          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {collections.map(({ category, pieces }) => (
              <li key={category.id}>
                <CollectionCard category={category} pieces={pieces} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

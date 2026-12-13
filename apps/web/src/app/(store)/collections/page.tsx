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
    <main className="min-h-dvh pt-[var(--header-h)] pb-24">
      <header className="mx-auto max-w-2xl px-5 py-14 text-center lg:py-20">
        <h1 className="text-4xl lg:text-6xl">Shop by collection</h1>
        <p className="text-caelens-muted mt-5 text-sm leading-relaxed">
          Every piece, sorted by what it is. Open a collection to filter by colour and size.
        </p>
      </header>

      <div className="mx-auto w-full max-w-[1600px] px-3 lg:px-12">
        {collections.length === 0 ? (
          <p className="text-caelens-muted text-center text-sm">
            The collections aren&apos;t available right now. Please try again shortly, or{' '}
            <Link href="/shop" className="underline underline-offset-4">
              browse the whole shop
            </Link>
            .
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-x-1 gap-y-12 xl:grid-cols-4">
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

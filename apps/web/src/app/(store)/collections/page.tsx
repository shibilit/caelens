import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import {
  GarmentSilhouette,
  shapeForCategory,
  type GarmentShape,
} from '@/components/home/garment-silhouette';
import { fetchCategories, fetchCollection } from '@/features/catalogue/api';
import type { CategorySummary } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Collections',
  description: 'Shirts, T-shirts, trousers and hoodies from CAELENS, by collection.',
  alternates: { canonical: '/collections' },
};

/** How many pieces each collection's card shows. */
const PREVIEW_COUNT = 3;

/**
 * One piece on a collection's card: its photograph, or until it has one, its
 * silhouette in its first colourway — the same stand-in the shop uses.
 * Decorative either way: the card's own text says where it leads.
 */
interface PreviewPiece {
  key: string;
  imageUrl: string | null;
  color: string;
}

interface CollectionPreview {
  category: CategorySummary;
  pieces: PreviewPiece[];
}

/**
 * The newest pieces in a collection, photographed ones first.
 *
 * Categories carry no artwork of their own, so the card shows what is
 * actually in the collection, which keeps it honest as the range changes.
 */
async function preview(category: CategorySummary): Promise<CollectionPreview> {
  const collection = await fetchCollection(category.slug, {
    sort: 'newest',
    pageSize: PREVIEW_COUNT * 2,
  });

  const pieces = (collection?.products.items ?? [])
    .map((product) => ({
      key: product.id,
      imageUrl: product.primaryImage?.url ?? null,
      color: product.colors[0]?.hexCode ?? '#9b8d7c',
    }))
    .sort((a, b) => Number(b.imageUrl !== null) - Number(a.imageUrl !== null))
    .slice(0, PREVIEW_COUNT);

  return { category, pieces };
}

export default async function CollectionsPage() {
  const categories = await fetchCategories();
  const collections = await Promise.all(
    categories.filter((category) => category.isActive).map(preview),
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

function CollectionCard({
  category,
  pieces,
}: {
  category: CategorySummary;
  pieces: PreviewPiece[];
}) {
  const [lead, ...rest] = pieces;
  const shape = shapeForCategory(category.slug);

  return (
    <Link
      href={`/collections/${category.slug}`}
      className="group border-caelens-ink/10 hover:border-caelens-ink/25 flex h-full flex-col overflow-hidden rounded-2xl border bg-[#fbf8f4]/70 transition-colors"
    >
      {/* One large piece over two small ones; an empty tile when the
          collection has nothing in it yet. */}
      <div className="grid aspect-[4/5] grid-cols-2 grid-rows-[2fr_1fr] gap-1 p-1">
        {lead ? (
          <>
            <Piece
              piece={lead}
              shape={shape}
              className={rest.length > 0 ? 'col-span-2' : 'col-span-2 row-span-2'}
              sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 25vw"
            />
            {rest.map((piece) => (
              <Piece
                key={piece.key}
                piece={piece}
                shape={shape}
                className={rest.length === 1 ? 'col-span-2' : undefined}
                sizes="(max-width: 640px) 50vw, (max-width: 1280px) 25vw, 12vw"
              />
            ))}
          </>
        ) : (
          <div className="col-span-2 row-span-2 rounded-xl bg-[linear-gradient(180deg,#fbf8f4,#ece4d8)]" />
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{category.name}</h2>
          <span className="text-caelens-ink/45 shrink-0 text-xs">
            {category.productCount} {category.productCount === 1 ? 'piece' : 'pieces'}
          </span>
        </div>
        {category.description && (
          <p className="text-caelens-ink/60 mt-2 text-sm leading-relaxed">{category.description}</p>
        )}
        <span className="mt-auto flex items-center gap-1.5 pt-5 text-sm font-medium">
          Explore
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-1"
            aria-hidden
          />
        </span>
      </div>
    </Link>
  );
}

function Piece({
  piece,
  shape,
  className,
  sizes,
}: {
  piece: PreviewPiece;
  shape: GarmentShape;
  className?: string;
  sizes: string;
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl bg-[linear-gradient(180deg,#fbf8f4,#ece4d8)]',
        className,
      )}
    >
      {piece.imageUrl ? (
        <Image
          src={piece.imageUrl}
          alt=""
          fill
          sizes={sizes}
          className="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
        />
      ) : (
        <GarmentSilhouette
          shape={shape}
          color={piece.color}
          className="absolute inset-0 size-full p-4 drop-shadow-[0_10px_18px_rgba(23,20,17,0.18)] transition-transform duration-700 group-hover:scale-[1.03]"
        />
      )}
    </div>
  );
}

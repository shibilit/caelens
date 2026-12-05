import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import {
  GarmentSilhouette,
  shapeForCategory,
  type GarmentShape,
} from '@/components/home/garment-silhouette';
import type { PreviewPiece } from '@/features/catalogue/collection-preview';
import type { CategorySummary } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

/**
 * A collection, drawn from what is in it: one large piece over two small
 * ones. Used on /collections and on the homepage.
 */
export function CollectionCard({
  category,
  pieces,
  heading = 'h2',
}: {
  category: CategorySummary;
  pieces: PreviewPiece[];
  /** The card's title level: h2 on its own page, h3 inside a homepage section. */
  heading?: 'h2' | 'h3';
}) {
  const Title = heading;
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
          <Title className="text-xl font-semibold tracking-tight">{category.name}</Title>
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

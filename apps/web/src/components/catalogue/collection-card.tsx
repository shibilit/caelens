import Image from 'next/image';
import Link from 'next/link';

import type { PreviewPiece } from '@/features/catalogue/collection-preview';
import type { CategorySummary } from '@/features/catalogue/types';
import { demoPhoto } from '@/lib/demo-photos';

/**
 * A collection, shown by the first piece in it: a tall frame with its name
 * underneath. Used on /collections and on the homepage.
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
  const [lead] = pieces;

  return (
    <Link href={`/collections/${category.slug}`} className="group block">
      <div className="bg-caelens-surface relative aspect-[2/3] overflow-hidden">
        <Image
          src={lead?.imageUrl ?? demoPhoto(category.name, category.slug)}
          alt=""
          fill
          sizes="(max-width: 1280px) 50vw, 25vw"
          className="object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.04]"
        />
      </div>

      <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-2 lg:pr-4 lg:pl-0">
        <Title className="eyebrow font-medium">{category.name}</Title>
        <span className="text-caelens-muted text-xs">
          {category.productCount} {category.productCount === 1 ? 'piece' : 'pieces'}
        </span>
      </div>
      {category.description && (
        <p className="text-caelens-muted mt-2 hidden px-2 text-sm leading-relaxed sm:block lg:pr-4 lg:pl-0">
          {category.description}
        </p>
      )}
    </Link>
  );
}

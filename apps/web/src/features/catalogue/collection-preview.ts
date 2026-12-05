import 'server-only';

import { fetchCollection } from '@/features/catalogue/api';
import type { CategorySummary } from '@/features/catalogue/types';

/** How many pieces each collection's card shows. */
const PREVIEW_COUNT = 3;

/**
 * One piece on a collection's card: its photograph, or until it has one, its
 * silhouette in its first colourway — the same stand-in the shop uses.
 * Decorative either way: the card's own text says where it leads.
 */
export interface PreviewPiece {
  key: string;
  imageUrl: string | null;
  color: string;
}

export interface CollectionPreview {
  category: CategorySummary;
  pieces: PreviewPiece[];
}

/**
 * The newest pieces in a collection, photographed ones first.
 *
 * Categories carry no artwork of their own, so the card shows what is
 * actually in the collection, which keeps it honest as the range changes.
 */
export async function previewCollection(category: CategorySummary): Promise<CollectionPreview> {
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

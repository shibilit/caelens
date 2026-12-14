'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

import { ProductGallery, type GalleryImage } from '@/components/catalogue/product-gallery';

/**
 * The colour being looked at, shared between the photographs and the picker,
 * which sit in different columns of the product page.
 */
const Choice = createContext<{ slug: string; choose: (slug: string) => void }>({
  slug: '',
  choose: () => {},
});

export const useColorChoice = () => useContext(Choice);

export function ColorChoice({ initial, children }: { initial: string; children: ReactNode }) {
  const [slug, choose] = useState(initial);

  return <Choice.Provider value={{ slug, choose }}>{children}</Choice.Provider>;
}

/**
 * The photographs for the chosen colour, with any that belong to no colour.
 * A colour with no photograph of its own shows them all, which is better than
 * showing nothing.
 */
export function ColorPhotos({
  images,
}: {
  images: Array<GalleryImage & { colorSlug?: string | null }>;
}) {
  const { slug } = useColorChoice();
  const ofColor = images.filter((image) => image.colorSlug === slug);
  const shown =
    ofColor.length > 0 ? [...ofColor, ...images.filter((image) => !image.colorSlug)] : images;

  // Keyed by colour so the gallery starts from its first picture again.
  return <ProductGallery key={ofColor.length > 0 ? slug : 'all'} images={shown} />;
}

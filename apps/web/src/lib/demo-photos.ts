/**
 * Pictures for things that have no photograph of their own yet. A photograph
 * uploaded from the dashboard always wins over these.
 *
 * Only the sample pieces that came with the shop borrow a stand-in (in
 * public/images/placeholder). Anything added from the dashboard shows a plain
 * "Photo coming soon" instead: somebody else's garment, in another colour,
 * would be telling the customer something untrue about theirs.
 */
export const NO_PHOTO = '/images/no-photo.jpg';

/** The seeded sample pieces, each with the stand-in it shows everywhere. */
const SAMPLES: Record<string, string> = {
  'Essential Hoodie': 'arrival-1',
  'Tapered Chino': 'arrival-2',
  'Utility Cargo': 'arrival-3',
  'Long Sleeve Crew': 'arrival-4',
  'Heavyweight Crew': 'polo-2',
  'Field Shirt': 'shirt-2',
  'Structured Overshirt': 'shirt-1',
};

/** The sample collections' covers, for before they have a photograph. */
const COVERS: Record<string, string> = {
  hoodies: 'knit-1',
  shirts: 'shirt-3',
  't-shirts': 'polo-1',
  trousers: 'trousers-1',
};

const path = (file: string | undefined) => (file ? `/images/placeholder/${file}.jpg` : NO_PHOTO);

/** The picture for one piece that has none, by the only thing every list knows. */
export function demoPhoto(name: string): string {
  return path(SAMPLES[name]);
}

/** The cover for a collection with no photographed piece in it. */
export function categoryPhoto(slug: string): string {
  return path(COVERS[slug]);
}

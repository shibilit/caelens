/**
 * Stand-in photographs for anything that has no picture of its own yet (in
 * public/images/placeholder). A photograph uploaded from the dashboard always wins
 * over these.
 *
 * Chosen from the product's name, so one piece shows the same picture on its
 * card, in the bag and on the order, where only the name is known.
 */
const POOLS = {
  hoodies: ['knit-1', 'knit-2', 'knit-3'],
  shirts: ['shirt-1', 'shirt-2', 'shirt-3'],
  't-shirts': ['polo-1', 'polo-2', 'polo-3', 'look-1'],
  trousers: ['trousers-1', 'trousers-2', 'trousers-3', 'trousers-4', 'trousers-5'],
  other: ['jacket-1', 'jacket-2', 'jacket-3', 'jacket-4', 'jacket-5'],
} as const;

/** Pieces given a picture of their own, ahead of the pool. */
const NAMED: Record<string, string> = {
  'Essential Hoodie': 'arrival-1',
  'Tapered Chino': 'arrival-2',
  'Utility Cargo': 'arrival-3',
  'Long Sleeve Crew': 'arrival-4',
};

type Pool = keyof typeof POOLS;

function poolFor(name: string, categorySlug?: string): Pool {
  if (categorySlug && categorySlug in POOLS) return categorySlug as Pool;

  if (/hoodie|sweatshirt/i.test(name)) return 'hoodies';
  if (/chino|cargo|trouser|pant|jean|short/i.test(name)) return 'trousers';
  if (/t-shirt|tee\b|crew/i.test(name)) return 't-shirts';
  if (/shirt/i.test(name)) return 'shirts';
  return 'other';
}

/** The pictures for one piece, starting from the one its name picks. */
export function demoPhotos(name: string, categorySlug?: string): string[] {
  const pool = POOLS[poolFor(name, categorySlug)];

  let hash = 0;
  for (const character of name.toLowerCase()) {
    hash = (hash * 151 + character.charCodeAt(0)) >>> 0;
  }

  const picked: string[] = pool.map((_, index) => pool[(hash + index) % pool.length]!);
  const own = NAMED[name];

  return (own ? [own, ...picked] : picked).map((file) => `/images/placeholder/${file}.jpg`);
}

export function demoPhoto(name: string, categorySlug?: string): string {
  return demoPhotos(name, categorySlug)[0]!;
}

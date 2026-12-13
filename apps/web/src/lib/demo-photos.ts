/**
 * Stand-in photographs for anything that has no picture of its own yet
 * (Pexels, free licence; in public/images/demo). A photograph uploaded from
 * the dashboard always wins over these.
 *
 * Chosen from the product's name, so one piece shows the same picture on its
 * card, in the bag and on the order, where only the name is known.
 */
const POOLS = {
  hoodies: ['hoodie-1', 'hoodie-2', 'hoodie-3'],
  shirts: ['shirt-1', 'shirt-2', 'shirt-3'],
  't-shirts': ['t-shirt-1', 't-shirt-2', 't-shirt-3'],
  trousers: ['t-shirt-2', 'trousers-1', 'trousers-3'],
  other: ['editorial-1', 'editorial-2', 'editorial-3'],
} as const;

type Pool = keyof typeof POOLS;

function poolFor(name: string, categorySlug?: string): Pool {
  if (categorySlug && categorySlug in POOLS) return categorySlug as Pool;

  if (/hoodie|sweatshirt/i.test(name)) return 'hoodies';
  if (/chino|cargo|trouser|pant|jean|short/i.test(name)) return 'trousers';
  if (/t-shirt|tee\b|crew/i.test(name)) return 't-shirts';
  if (/shirt/i.test(name)) return 'shirts';
  return 'other';
}

/** Three pictures for one piece, starting from the one its name picks. */
export function demoPhotos(name: string, categorySlug?: string): string[] {
  const pool = POOLS[poolFor(name, categorySlug)];

  let hash = 0;
  for (const character of name.toLowerCase()) {
    hash = (hash * 37 + character.charCodeAt(0)) >>> 0;
  }

  return pool.map((_, index) => `/images/demo/${pool[(hash + index) % pool.length]}.jpg`);
}

export function demoPhoto(name: string, categorySlug?: string): string {
  return demoPhotos(name, categorySlug)[0]!;
}

/**
 * Turns a name into a URL slug.
 *
 * Deliberately conservative: strip accents, keep letters and digits, collapse
 * everything else to single hyphens. A slug is part of a public URL that gets
 * shared and indexed, so predictable beats clever.
 */
export function slugify(input: string): string {
  const slug = input
    .normalize('NFKD')
    // Drop combining marks left behind by the decomposition.
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);

  // A name of nothing but punctuation would otherwise produce an empty slug.
  return slug || 'item';
}

/**
 * Appends -2, -3 ... until the slug is free.
 *
 * `countExisting` is passed in rather than a Prisma model, so this works for
 * products, categories and colours without knowing about any of them.
 */
export async function uniqueSlug(
  base: string,
  countExisting: (candidate: string) => Promise<number>,
): Promise<string> {
  const root = slugify(base);

  if ((await countExisting(root)) === 0) return root;

  // Bounded: an unbounded loop here would hang on a pathological dataset.
  for (let suffix = 2; suffix <= 50; suffix += 1) {
    const candidate = `${root}-${suffix}`;
    if ((await countExisting(candidate)) === 0) return candidate;
  }

  // Fall back to something guaranteed free rather than failing the request.
  return `${root}-${Date.now().toString(36)}`;
}

/* eslint-disable no-console */
import { ProductStatus } from '../../src/generated/prisma/enums';
import type { PrismaClient } from '../../src/generated/prisma/client';

/**
 * Starter catalogue for development.
 *
 * Shapes and sizes a real CAELENS range would have, so the storefront's grid,
 * filters and product pages can be built and reviewed against something that
 * behaves like the real thing. Idempotent: every write is an upsert keyed on a
 * slug or SKU, so running it again changes nothing.
 *
 * Production never runs this — `prisma migrate deploy` applies migrations and
 * nothing else.
 */

/** Rupees to paise. Money is stored as integer minor units. */
const inr = (rupees: number): number => Math.round(rupees * 100);

const CATEGORIES = [
  {
    slug: 'shirts',
    name: 'Shirts',
    position: 1,
    description: 'Overshirts, field shirts and everyday button-downs.',
  },
  {
    slug: 't-shirts',
    name: 'T-Shirts',
    position: 2,
    description: 'Heavyweight crews and long-sleeves that hold their shape.',
  },
  {
    slug: 'trousers',
    name: 'Trousers',
    position: 3,
    description: 'Cut clean, built to be worn more than occasionally.',
  },
  {
    slug: 'hoodies',
    name: 'Hoodies',
    position: 4,
    description: 'Loopback cotton, weighted for the cooler months.',
  },
] as const;

const COLORS = [
  { slug: 'sand', name: 'Sand', hexCode: '#d3b194', position: 1 },
  { slug: 'ecru', name: 'Ecru', hexCode: '#efe9df', position: 2 },
  { slug: 'olive', name: 'Olive', hexCode: '#484629', position: 3 },
  { slug: 'ink', name: 'Ink', hexCode: '#1d202b', position: 4 },
  { slug: 'black', name: 'Black', hexCode: '#0a0a0a', position: 5 },
  { slug: 'clay', name: 'Clay', hexCode: '#8a6448', position: 6 },
] as const;

type CategorySlug = (typeof CATEGORIES)[number]['slug'];
type ColorSlug = (typeof COLORS)[number]['slug'];

interface SeedProduct {
  slug: string;
  name: string;
  category: CategorySlug;
  description: string;
  shortDescription: string;
  basePrice: number;
  compareAtPrice?: number;
  material: string;
  careInstructions: string;
  isFeatured: boolean;
  /** SKU stem; the size and colour are appended. */
  skuStem: string;
  sizes: readonly string[];
  colors: readonly ColorSlug[];
}

const ALPHA_SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
const WAIST_SIZES = ['30', '32', '34', '36', '38'] as const;

const PRODUCTS: SeedProduct[] = [
  {
    slug: 'structured-overshirt',
    name: 'Structured Overshirt',
    category: 'shirts',
    shortDescription: 'A shirt with the presence of a jacket.',
    description:
      'Cut from a heavy cotton twill that holds its shape without feeling stiff. Worn open over a tee or buttoned on its own, it carries the weight of a light jacket while moving like a shirt. Two chest pockets, a straight hem, and a collar that stands up on its own after a few wears.',
    basePrice: inr(2490),
    material: '100% cotton twill, 280gsm',
    careInstructions:
      'Machine wash cold with like colours. Line dry in shade. Warm iron if needed.',
    isFeatured: true,
    skuStem: 'CAE-SHO',
    sizes: ALPHA_SIZES,
    colors: ['sand', 'olive', 'ink'],
  },
  {
    slug: 'field-shirt',
    name: 'Field Shirt',
    category: 'shirts',
    shortDescription: 'Utility lines, softened.',
    description:
      'A workwear silhouette cut closer than the original. Bellows pockets, a reinforced yoke, and a brushed finish that takes the edge off the twill. Designed to be the layer you reach for without thinking about it.',
    basePrice: inr(2290),
    compareAtPrice: inr(2890),
    material: '98% cotton, 2% elastane',
    careInstructions: 'Machine wash cold. Do not bleach. Tumble dry low.',
    isFeatured: true,
    skuStem: 'CAE-SHF',
    sizes: ALPHA_SIZES,
    colors: ['olive', 'sand', 'black'],
  },
  {
    slug: 'heavyweight-crew',
    name: 'Heavyweight Crew',
    category: 't-shirts',
    shortDescription: 'The tee that survives the wash.',
    description:
      'A 240gsm combed cotton crew with a ribbed collar that does not stretch out. Cut with a little room through the body and a sleeve that sits mid-bicep. The one you buy in three colours.',
    basePrice: inr(1690),
    material: '100% combed cotton, 240gsm',
    careInstructions: 'Machine wash cold, inside out. Line dry.',
    isFeatured: true,
    skuStem: 'CAE-TSH',
    sizes: ALPHA_SIZES,
    colors: ['ecru', 'black', 'ink', 'olive'],
  },
  {
    slug: 'long-sleeve-crew',
    name: 'Long Sleeve Crew',
    category: 't-shirts',
    shortDescription: 'Same weight, more sleeve.',
    description:
      'The Heavyweight Crew with the sleeves run long and the cuffs ribbed to match the collar. Layers under an overshirt without bunching.',
    basePrice: inr(1890),
    material: '100% combed cotton, 240gsm',
    careInstructions: 'Machine wash cold, inside out. Line dry.',
    isFeatured: false,
    skuStem: 'CAE-TSL',
    sizes: ALPHA_SIZES,
    colors: ['ecru', 'black', 'clay'],
  },
  {
    slug: 'utility-cargo',
    name: 'Utility Cargo',
    category: 'trousers',
    shortDescription: 'Pockets that earn their place.',
    description:
      'A tapered cargo in a washed ripstop, with the leg pockets set back so they sit flat rather than flaring. Elastic at the back of the waist, a clean front, and a hem that breaks once over a boot.',
    basePrice: inr(2790),
    material: '100% cotton ripstop',
    careInstructions: 'Machine wash cold. Tumble dry low. Warm iron.',
    isFeatured: true,
    skuStem: 'CAE-TRC',
    sizes: WAIST_SIZES,
    colors: ['sand', 'olive', 'black'],
  },
  {
    slug: 'tapered-chino',
    name: 'Tapered Chino',
    category: 'trousers',
    shortDescription: 'Clean through the leg.',
    description:
      'A mid-rise chino with a gentle taper from the knee. Enough structure to hold a crease, enough give to sit down in. The trouser that works on both sides of six o-clock.',
    basePrice: inr(2590),
    material: '97% cotton, 3% elastane',
    careInstructions: 'Machine wash cold. Line dry. Warm iron.',
    isFeatured: false,
    skuStem: 'CAE-TRH',
    sizes: WAIST_SIZES,
    colors: ['sand', 'ink', 'clay'],
  },
  {
    slug: 'essential-hoodie',
    name: 'Essential Hoodie',
    category: 'hoodies',
    shortDescription: 'Loopback cotton, properly weighted.',
    description:
      'A 400gsm loopback hoodie with a double-layer hood that stands rather than flops, and cuffs that hold. Cut straight through the body so it layers over a shirt without pulling.',
    basePrice: inr(2990),
    material: '100% loopback cotton, 400gsm',
    careInstructions: 'Machine wash cold, inside out. Do not tumble dry.',
    isFeatured: true,
    skuStem: 'CAE-HDE',
    sizes: ALPHA_SIZES,
    colors: ['black', 'ink', 'sand'],
  },
];

/**
 * Stock that looks like a real shelf: middle sizes deep, ends thin, and one
 * variant deliberately at zero so the storefront's sold-out state is visible
 * without anyone having to arrange it.
 */
function stockFor(size: string, index: number): number {
  if (size === 'XXL' || size === '38') return index % 3 === 0 ? 0 : 2;
  if (size === 'S' || size === '30') return 4;
  if (size === 'XL' || size === '36') return 6;
  return 10 + (index % 5);
}

export async function seedCatalogue(prisma: PrismaClient): Promise<void> {
  const categoryIds = new Map<string, string>();
  for (const category of CATEGORIES) {
    const row = await prisma.category.upsert({
      where: { slug: category.slug },
      update: {
        name: category.name,
        position: category.position,
        description: category.description,
      },
      create: { ...category },
    });
    categoryIds.set(category.slug, row.id);
  }
  console.log(`Categories: ${CATEGORIES.length}`);

  const colorIds = new Map<string, string>();
  for (const color of COLORS) {
    const row = await prisma.color.upsert({
      where: { slug: color.slug },
      update: { name: color.name, hexCode: color.hexCode, position: color.position },
      create: { ...color },
    });
    colorIds.set(color.slug, row.id);
  }
  console.log(`Colours: ${COLORS.length}`);

  let variantCount = 0;

  for (const product of PRODUCTS) {
    const categoryId = categoryIds.get(product.category);
    if (!categoryId) throw new Error(`Unknown category ${product.category}`);

    const row = await prisma.product.upsert({
      where: { slug: product.slug },
      update: {
        name: product.name,
        description: product.description,
        shortDescription: product.shortDescription,
        basePrice: product.basePrice,
        compareAtPrice: product.compareAtPrice ?? null,
        material: product.material,
        careInstructions: product.careInstructions,
        isFeatured: product.isFeatured,
        categoryId,
      },
      create: {
        slug: product.slug,
        name: product.name,
        description: product.description,
        shortDescription: product.shortDescription,
        basePrice: product.basePrice,
        compareAtPrice: product.compareAtPrice ?? null,
        material: product.material,
        careInstructions: product.careInstructions,
        isFeatured: product.isFeatured,
        categoryId,
        status: ProductStatus.PUBLISHED,
        publishedAt: new Date(),
      },
    });

    let position = 0;
    for (const colorSlug of product.colors) {
      const colorId = colorIds.get(colorSlug);
      if (!colorId) throw new Error(`Unknown colour ${colorSlug}`);

      for (const size of product.sizes) {
        const sku = `${product.skuStem}-${colorSlug.toUpperCase().slice(0, 3)}-${size}`;
        const stock = stockFor(size, position);

        // Upsert on SKU, then only set stock when the variant is new: a seed
        // re-run must not quietly overwrite a real stock count.
        const existing = await prisma.productVariant.findUnique({ where: { sku } });

        if (existing) {
          await prisma.productVariant.update({
            where: { sku },
            data: { isActive: true, position },
          });
        } else {
          const created = await prisma.productVariant.create({
            data: {
              productId: row.id,
              sku,
              size,
              colorId,
              stockQuantity: stock,
              position,
            },
          });

          if (stock > 0) {
            await prisma.inventoryMovement.create({
              data: {
                variantId: created.id,
                delta: stock,
                balance: stock,
                reason: 'RECEIPT',
                note: 'Opening stock from the development seed',
              },
            });
          }
        }

        position += 1;
        variantCount += 1;
      }
    }
  }

  console.log(`Products: ${PRODUCTS.length}, variants: ${variantCount}`);
  console.log('No product photography is seeded. Upload images from /admin/products.');
}

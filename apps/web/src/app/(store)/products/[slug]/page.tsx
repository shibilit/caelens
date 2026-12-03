import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ProductCard } from '@/components/catalogue/product-card';
import { VariantPicker } from '@/components/catalogue/variant-picker';
import { GarmentSilhouette, type GarmentShape } from '@/components/home/garment-silhouette';
import { fetchProduct, fetchProducts, fetchRelated } from '@/features/catalogue/api';
import { JsonLd, productJsonLd } from '@/features/catalogue/structured-data';
import { siteUrl } from '@/lib/env';

const SHAPE_BY_CATEGORY: Record<string, GarmentShape> = {
  shirts: 'shirt',
  't-shirts': 'crew',
  hoodies: 'hoodie',
  trousers: 'pants',
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await fetchProduct(slug);

  if (!product) return { title: 'Product not found' };

  return {
    title: product.name,
    description: product.shortDescription ?? product.description.slice(0, 160),
    // One address per product, so filtered or tracked links to it are not
    // counted as duplicates of the same page.
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.name,
      description: product.shortDescription ?? undefined,
      type: 'website',
      images: product.images[0] ? [{ url: product.images[0].url }] : undefined,
    },
  };
}

export async function generateStaticParams() {
  const products = await fetchProducts({ pageSize: 60 });
  return products.items.map((product) => ({ slug: product.slug }));
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await fetchProduct(slug);

  if (!product) notFound();

  const related = await fetchRelated(slug);
  const shape = SHAPE_BY_CATEGORY[product.category.slug] ?? 'shirt';

  const base = siteUrl.replace(/\/$/, '');

  return (
    <main className="min-h-dvh pt-28 pb-24">
      <JsonLd data={productJsonLd(product, `${base}/products/${product.slug}`, base)} />

      <div className="mx-auto w-full max-w-[1400px] px-6 lg:px-20">
        <nav aria-label="Breadcrumb" className="text-caelens-cream/45 mb-10 text-xs">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/shop" className="hover:text-caelens-cream">
                Shop
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link
                href={`/collections/${product.category.slug}`}
                className="hover:text-caelens-cream"
              >
                {product.category.name}
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li className="text-caelens-cream/70">{product.name}</li>
          </ol>
        </nav>

        <div className="grid gap-12 lg:grid-cols-2 lg:gap-20">
          {/* Gallery */}
          <div className="space-y-4">
            <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-[linear-gradient(180deg,#fbf8f4,#e8e0d4)]">
              {product.images[0] ? (
                <Image
                  src={product.images[0].url}
                  alt={product.images[0].altText || product.name}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 640px"
                  className="object-cover"
                />
              ) : (
                <GarmentSilhouette
                  shape={shape}
                  color={product.colors[0]?.hexCode ?? '#9b8d7c'}
                  className="absolute inset-0 size-full p-14 drop-shadow-[0_18px_30px_rgba(23,20,17,0.2)]"
                />
              )}
            </div>

            {product.images.length > 1 && (
              <ul className="grid grid-cols-4 gap-3">
                {product.images.slice(1, 5).map((image) => (
                  <li
                    key={image.id}
                    className="relative aspect-square overflow-hidden rounded-xl bg-white/5"
                  >
                    <Image
                      src={image.url}
                      alt={image.altText || product.name}
                      fill
                      sizes="160px"
                      className="object-cover"
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Detail */}
          <div>
            <p className="text-caelens-gold text-[11px] tracking-[0.3em] uppercase">
              {product.category.name}
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white lg:text-5xl">
              {product.name}
            </h1>
            {product.shortDescription && (
              <p className="text-caelens-cream/60 mt-3 text-base">{product.shortDescription}</p>
            )}

            <div className="mt-10">
              <VariantPicker product={product} />
            </div>

            <div className="mt-12 space-y-8 border-t border-white/8 pt-10">
              <section>
                <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Details</h2>
                <p className="text-caelens-cream/65 mt-4 leading-relaxed whitespace-pre-line">
                  {product.description}
                </p>
              </section>

              {product.material && (
                <section>
                  <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Fabric</h2>
                  <p className="text-caelens-cream/65 mt-3 text-sm">{product.material}</p>
                </section>
              )}

              {product.careInstructions && (
                <section>
                  <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Care</h2>
                  <p className="text-caelens-cream/65 mt-3 text-sm">{product.careInstructions}</p>
                </section>
              )}
            </div>
          </div>
        </div>

        {related.length > 0 && (
          <section aria-labelledby="related-heading" className="mt-28">
            <h2 id="related-heading" className="text-2xl font-semibold text-white">
              More from {product.category.name}
            </h2>
            <ul className="mt-8 grid grid-cols-2 gap-5 sm:grid-cols-3 xl:grid-cols-4">
              {related.map((item) => (
                <li key={item.id}>
                  <ProductCard product={item} theme="dark" />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ProductCard } from '@/components/catalogue/product-card';
import { VariantPicker } from '@/components/catalogue/variant-picker';
import { ColorChoice, ColorPhotos } from '@/features/catalogue/color-choice';
import type { ProductDetail } from '@/features/catalogue/types';
import { Reveal } from '@/components/motion/reveal';
import {
  fetchProduct,
  fetchProducts,
  fetchRelated,
  fetchShopPromises,
} from '@/features/catalogue/api';
import { JsonLd, productJsonLd } from '@/features/catalogue/structured-data';
import { demoPhoto } from '@/lib/demo-photos';
import { siteUrl } from '@/lib/env';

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

  const [related, promises] = await Promise.all([fetchRelated(slug), fetchShopPromises()]);

  const base = siteUrl.replace(/\/$/, '');

  return (
    <main className="min-h-dvh pt-[var(--header-h)] pb-24">
      <JsonLd data={productJsonLd(product, `${base}/products/${product.slug}`, base)} />

      <div className="mx-auto w-full max-w-[1600px] lg:px-12">
        <nav aria-label="Breadcrumb" className="text-caelens-muted px-5 py-5 text-xs lg:px-0">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/shop" className="link-line">
                Shop
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link href={`/collections/${product.category.slug}`} className="link-line">
                {product.category.name}
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li className="text-caelens-ink">{product.name}</li>
          </ol>
        </nav>

        <ColorChoice initial={startingColor(product)}>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-16 xl:gap-24">
            <ColorPhotos
              images={
                product.images.length > 0
                  ? product.images.map((image) => ({
                      id: image.id,
                      url: image.url,
                      alt: image.altText || product.name,
                      colorSlug: image.colorSlug,
                    }))
                  : [{ id: 'stand-in', url: demoPhoto(product.name), alt: product.name }]
              }
            />

            {/* Detail. Stays in view while the photographs are looked at. */}
            <div className="px-5 lg:sticky lg:top-24 lg:px-0 lg:py-4">
              <p className="eyebrow text-caelens-muted">{product.category.name}</p>
              <h1 className="mt-3 text-3xl lg:text-5xl">{product.name}</h1>
              {product.shortDescription && (
                <p className="text-caelens-muted mt-3 text-sm">{product.shortDescription}</p>
              )}

              <div className="mt-8">
                <VariantPicker product={product} promises={promises} />
              </div>

              <div className="border-caelens-line mt-8 border-t">
                <Disclosure title="Details" open>
                  <p className="whitespace-pre-line">{product.description}</p>
                </Disclosure>
                {product.material && <Disclosure title="Fabric">{product.material}</Disclosure>}
                {product.careInstructions && (
                  <Disclosure title="Care">{product.careInstructions}</Disclosure>
                )}
              </div>
            </div>
          </div>
        </ColorChoice>

        {related.length > 0 && (
          <section aria-labelledby="related-heading" className="mt-24 px-3 lg:mt-36 lg:px-0">
            <h2 id="related-heading" className="mb-10 px-2 text-2xl lg:px-0 lg:text-4xl">
              More from {product.category.name}
            </h2>
            <Reveal variant="stagger">
              <ul className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-5">
                {related.map((item) => (
                  <li key={item.id}>
                    <ProductCard product={item} />
                  </li>
                ))}
              </ul>
            </Reveal>
          </section>
        )}
      </div>
    </main>
  );
}

/** The first colour that can be bought, so the page does not open on a sold-out one. */
function startingColor(product: ProductDetail): string {
  const available = product.variants.find((variant) => variant.inStock) ?? product.variants[0];
  return available?.color.slug ?? '';
}

/** One heading that opens: the native element, so it needs no JavaScript. */
function Disclosure({
  title,
  open,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="border-caelens-line group border-b">
      <summary className="eyebrow flex cursor-pointer list-none items-center justify-between py-5 [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden className="text-base transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="text-caelens-muted pb-6 text-sm leading-7">{children}</div>
    </details>
  );
}

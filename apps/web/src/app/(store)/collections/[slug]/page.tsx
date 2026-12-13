import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { FilterPanel } from '@/components/catalogue/filter-panel';
import { Pagination, ProductGrid } from '@/components/catalogue/product-grid';
import {
  buildProductQuery,
  fetchCategories,
  fetchCollection,
  fetchFilterOptions,
} from '@/features/catalogue/api';

type SearchParams = Record<string, string | string[] | undefined>;

function one(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function list(params: SearchParams, key: string): string[] | undefined {
  const value = one(params, key);
  if (!value) return undefined;
  const parts = value.split(',').filter(Boolean);
  return parts.length > 0 ? parts : undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const categories = await fetchCategories();
  const category = categories.find((candidate) => candidate.slug === slug);

  if (!category) return { title: 'Collection not found' };

  return {
    title: category.name,
    description: category.description ?? `${category.name} from CAELENS.`,
  };
}

/** Pre-renders a page per category at build time; the rest are rendered on demand. */
export async function generateStaticParams() {
  const categories = await fetchCategories();
  return categories.map((category) => ({ slug: category.slug }));
}

export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { slug } = await params;
  const search = await searchParams;

  const query = {
    colors: list(search, 'colors'),
    sizes: list(search, 'sizes'),
    sort: one(search, 'sort'),
    page: Number(one(search, 'page') ?? 1) || 1,
    pageSize: 24,
  };

  const [collection, filters] = await Promise.all([
    fetchCollection(slug, query),
    fetchFilterOptions(slug),
  ]);

  if (!collection) notFound();

  const { category, products } = collection;

  return (
    <main className="min-h-dvh pt-[var(--header-h)] pb-24">
      <header className="mx-auto max-w-2xl px-5 py-14 text-center lg:py-20">
        <p className="eyebrow text-caelens-muted">Collection</p>
        <h1 className="mt-4 text-4xl lg:text-6xl">{category.name}</h1>
        {category.description && (
          <p className="text-caelens-muted mt-5 text-sm leading-relaxed">{category.description}</p>
        )}
      </header>

      <Suspense fallback={<div className="h-14" />}>
        <FilterPanel options={filters} lockedCategory={slug} total={products.meta.totalItems} />
      </Suspense>

      <div className="mx-auto w-full max-w-[1600px] px-3 lg:px-12">
        <ProductGrid
          products={products.items}
          emptyMessage="Nothing in this collection matches those filters."
        />
        <Pagination
          meta={products.meta}
          buildHref={(page) => `/collections/${slug}${buildProductQuery({ ...query, page })}`}
        />
      </div>
    </main>
  );
}

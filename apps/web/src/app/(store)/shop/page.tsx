import type { Metadata } from 'next';
import { Suspense } from 'react';

import { FilterPanel } from '@/components/catalogue/filter-panel';
import { Pagination, ProductGrid } from '@/components/catalogue/product-grid';
import {
  buildProductQuery,
  fetchCategories,
  fetchFilterOptions,
  fetchProducts,
} from '@/features/catalogue/api';

export const metadata: Metadata = {
  title: 'Shop',
  description: 'Every CAELENS piece: shirts, T-shirts, trousers and outerwear.',
};

type SearchParams = Record<string, string | string[] | undefined>;

/** Query strings are untrusted input; read one value and nothing else. */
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

export default async function ShopPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;

  const query = {
    category: one(params, 'category'),
    colors: list(params, 'colors'),
    sizes: list(params, 'sizes'),
    q: one(params, 'q'),
    sort: one(params, 'sort'),
    page: Number(one(params, 'page') ?? 1) || 1,
    pageSize: 24,
  };

  const [products, categories, filters] = await Promise.all([
    fetchProducts(query),
    fetchCategories(),
    fetchFilterOptions(query.category),
  ]);

  return (
    <main className="min-h-dvh pt-[var(--header-h)] pb-24">
      <header className="px-5 py-14 text-center lg:py-20">
        <h1 className="text-4xl lg:text-6xl">
          {query.q ? `Results for "${query.q}"` : 'Everything'}
        </h1>
        <p className="text-caelens-muted mt-4 text-sm">
          {products.meta.totalItems} {products.meta.totalItems === 1 ? 'piece' : 'pieces'}
        </p>
      </header>

      {/* useSearchParams needs a Suspense boundary during prerender. */}
      <Suspense fallback={<div className="h-14" />}>
        <FilterPanel options={filters} categories={categories} total={products.meta.totalItems} />
      </Suspense>

      <div className="mx-auto w-full max-w-[1600px] px-3 lg:px-12">
        <ProductGrid
          products={products.items}
          emptyMessage={query.q ? `Nothing found for “${query.q}”.` : undefined}
        />
        <Pagination
          meta={products.meta}
          buildHref={(page) => `/shop${buildProductQuery({ ...query, page })}`}
        />
      </div>
    </main>
  );
}

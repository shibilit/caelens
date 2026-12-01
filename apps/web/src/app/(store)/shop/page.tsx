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
    <main className="bg-caelens-light text-caelens-ink min-h-dvh pt-32 pb-24">
      <div className="mx-auto w-full max-w-[1600px] px-6 lg:px-20">
        <header className="mb-12">
          <p className="text-caelens-ink/45 text-[11px] tracking-[0.38em] uppercase">Shop</p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight lg:text-5xl">
            {query.q ? `Results for "${query.q}"` : 'Everything'}
          </h1>
          <p className="text-caelens-ink/55 mt-3 text-sm">
            {products.meta.totalItems} {products.meta.totalItems === 1 ? 'piece' : 'pieces'}
          </p>
        </header>

        <div className="grid gap-12 lg:grid-cols-[220px_1fr] lg:gap-16">
          {/* useSearchParams needs a Suspense boundary during prerender. */}
          <Suspense fallback={<div className="h-96" />}>
            <FilterPanel options={filters} categories={categories} />
          </Suspense>

          <div>
            <ProductGrid products={products.items} />
            <Pagination
              meta={products.meta}
              buildHref={(page) => `/shop${buildProductQuery({ ...query, page })}`}
            />
          </div>
        </div>
      </div>
    </main>
  );
}

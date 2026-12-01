import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { formatPaise } from '@caelens/shared';

import { getAdminProducts } from '@/features/admin-catalogue/server';
import type { ProductStatus } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Products' };
export const dynamic = 'force-dynamic';

const STATUS_TABS: Array<{ label: string; value?: ProductStatus }> = [
  { label: 'All' },
  { label: 'Published', value: 'PUBLISHED' },
  { label: 'Drafts', value: 'DRAFT' },
  { label: 'Archived', value: 'ARCHIVED' },
];

const STATUS_STYLES: Record<ProductStatus, string> = {
  PUBLISHED: 'bg-emerald-400/15 text-emerald-300',
  DRAFT: 'bg-white/10 text-caelens-cream/70',
  ARCHIVED: 'bg-amber-400/15 text-amber-300',
};

type SearchParams = Record<string, string | string[] | undefined>;

function one(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const status = one(params, 'status');
  const q = one(params, 'q');
  const page = Number(one(params, 'page') ?? 1) || 1;

  const products = await getAdminProducts({ q, status, page });

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-white">Products</h1>
          <p className="text-caelens-cream/55 mt-2 text-sm">
            {products.meta.totalItems} in the catalogue.
          </p>
        </div>

        <Link
          href="/admin/products/new"
          className="rounded-pill bg-caelens-cream text-caelens-ink inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium transition-colors hover:bg-white"
        >
          <Plus className="size-4" />
          New product
        </Link>
      </div>

      {/* A plain GET form: search survives a reload and can be bookmarked. */}
      <form method="get" className="mt-8 flex flex-wrap items-center gap-3">
        <input
          type="search"
          name="q"
          defaultValue={q ?? ''}
          placeholder="Search by name, slug or SKU"
          aria-label="Search products"
          className="text-caelens-cream placeholder:text-caelens-cream/30 focus:border-caelens-gold/60 min-w-64 flex-1 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2.5 text-sm focus:outline-none"
        />
        {status && <input type="hidden" name="status" value={status} />}
        <button
          type="submit"
          className="rounded-pill text-caelens-cream border border-white/15 px-5 py-2.5 text-sm transition-colors hover:border-white/40 hover:text-white"
        >
          Search
        </button>
      </form>

      <nav aria-label="Filter by status" className="mt-6 flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => {
          const href = new URLSearchParams();
          if (tab.value) href.set('status', tab.value);
          if (q) href.set('q', q);
          const query = href.toString();
          const isActive = (status ?? '') === (tab.value ?? '');

          return (
            <Link
              key={tab.label}
              href={query ? `/admin/products?${query}` : '/admin/products'}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'rounded-pill px-4 py-1.5 text-sm transition-colors',
                isActive
                  ? 'bg-caelens-cream text-caelens-ink font-medium'
                  : 'text-caelens-cream/60 hover:bg-white/5 hover:text-white',
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {products.items.length === 0 ? (
        <p className="text-caelens-cream/50 mt-12 text-sm">
          Nothing here yet. Create your first product.
        </p>
      ) : (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-3xl border-collapse text-left text-sm">
            <thead>
              <tr className="text-caelens-cream/45 border-b border-white/10 text-xs tracking-wider uppercase">
                <th scope="col" className="py-3 pr-4 font-medium">
                  Product
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Category
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Price
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Sizes
                </th>
                <th scope="col" className="py-3 pr-4 font-medium">
                  Stock
                </th>
                <th scope="col" className="py-3 font-medium">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {products.items.map((product) => (
                <tr key={product.id} className="border-b border-white/5 last:border-b-0">
                  <td className="py-3.5 pr-4">
                    <Link
                      href={`/admin/products/${product.id}`}
                      className="font-medium text-white hover:underline"
                    >
                      {product.name}
                    </Link>
                    <span className="text-caelens-cream/35 block font-mono text-xs">
                      {product.slug}
                    </span>
                  </td>
                  <td className="text-caelens-cream/65 py-3.5 pr-4">{product.category.name}</td>
                  <td className="text-caelens-cream/65 py-3.5 pr-4">
                    {formatPaise(product.basePrice)}
                  </td>
                  <td className="text-caelens-cream/65 py-3.5 pr-4">{product.variantCount}</td>
                  <td
                    className={cn(
                      'py-3.5 pr-4',
                      product.totalStock === 0 ? 'text-red-300' : 'text-caelens-cream/65',
                    )}
                  >
                    {product.totalStock}
                  </td>
                  <td className="py-3.5">
                    <span
                      className={cn(
                        'rounded-pill px-2.5 py-1 text-[10px] font-medium',
                        STATUS_STYLES[product.status],
                      )}
                    >
                      {product.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

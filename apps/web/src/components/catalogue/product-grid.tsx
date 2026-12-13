import Link from 'next/link';

import { ProductCard } from '@/components/catalogue/product-card';
import type { Paginated, ProductCard as ProductCardData } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

export function ProductGrid({
  products,
  theme = 'light',
  emptyMessage = 'Nothing matches those filters yet.',
}: {
  products: ProductCardData[];
  theme?: 'light' | 'dark';
  emptyMessage?: string;
}) {
  if (products.length === 0) {
    return (
      <p
        className={cn(
          'py-16 text-center text-sm',
          theme === 'dark' ? 'text-caelens-muted' : 'text-caelens-muted',
        )}
      >
        {emptyMessage}
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-5 lg:gap-y-14">
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} theme={theme} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Page links.
 *
 * Plain links rather than buttons, so a page of results can be shared,
 * bookmarked and crawled — and so it still works before JavaScript loads.
 */
export function Pagination({
  meta,
  buildHref,
  theme = 'light',
}: {
  meta: Paginated<unknown>['meta'];
  buildHref: (page: number) => string;
  theme?: 'light' | 'dark';
}) {
  if (meta.totalPages <= 1) return null;

  const pages = Array.from({ length: meta.totalPages }, (_, index) => index + 1);
  const isDark = theme === 'dark';

  return (
    <nav aria-label="Pagination" className="mt-12 flex items-center justify-center gap-2">
      {meta.page > 1 && (
        <Link
          href={buildHref(meta.page - 1)}
          rel="prev"
          className={cn(
            'rounded-pill border px-4 py-2 text-sm transition-colors',
            isDark
              ? 'text-caelens-muted border-caelens-line hover:text-white'
              : 'border-caelens-line text-caelens-muted hover:text-caelens-ink',
          )}
        >
          Previous
        </Link>
      )}

      {pages.map((page) => (
        <Link
          key={page}
          href={buildHref(page)}
          aria-current={page === meta.page ? 'page' : undefined}
          className={cn(
            'rounded-pill min-w-10 px-3 py-2 text-center text-sm transition-colors',
            page === meta.page
              ? isDark
                ? 'bg-caelens-cream text-caelens-bg font-medium'
                : 'bg-caelens-ink text-caelens-light font-medium'
              : isDark
                ? 'text-caelens-muted hover:text-white'
                : 'text-caelens-muted hover:text-caelens-ink',
          )}
        >
          {page}
        </Link>
      ))}

      {meta.hasNextPage && (
        <Link
          href={buildHref(meta.page + 1)}
          rel="next"
          className={cn(
            'rounded-pill border px-4 py-2 text-sm transition-colors',
            isDark
              ? 'text-caelens-muted border-caelens-line hover:text-white'
              : 'border-caelens-line text-caelens-muted hover:text-caelens-ink',
          )}
        >
          Next
        </Link>
      )}
    </nav>
  );
}

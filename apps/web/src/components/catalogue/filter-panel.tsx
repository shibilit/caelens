'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { X } from 'lucide-react';
import { useCallback } from 'react';
import { formatPaise } from '@caelens/shared';

import type { CategorySummary, FilterOptions } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price-asc', label: 'Price, low to high' },
  { value: 'price-desc', label: 'Price, high to low' },
  { value: 'name', label: 'Name' },
] as const;

/**
 * Filters, held in the URL rather than component state.
 *
 * A filtered grid is a page a shopper shares, bookmarks and goes back to. The
 * URL is the one piece of state that survives all three, so it is the source
 * of truth and React state is not involved.
 */
export function FilterPanel({
  options,
  categories,
  /** Set on a collection page, where the category is fixed by the route. */
  lockedCategory,
}: {
  options: FilterOptions;
  categories?: CategorySummary[];
  lockedCategory?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const selected = useCallback(
    (key: string): string[] => {
      const raw = searchParams.get(key);
      return raw ? raw.split(',').filter(Boolean) : [];
    },
    [searchParams],
  );

  const apply = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      // Any filter change invalidates the current page number.
      params.delete('page');

      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const toggle = useCallback(
    (key: string, value: string) => {
      apply((params) => {
        const current = (params.get(key)?.split(',') ?? []).filter(Boolean);
        const next = current.includes(value)
          ? current.filter((item) => item !== value)
          : [...current, value];

        if (next.length > 0) params.set(key, next.join(','));
        else params.delete(key);
      });
    },
    [apply],
  );

  const activeColors = selected('colors');
  const activeSizes = selected('sizes');
  const activeCategory = searchParams.get('category');
  const activeSort = searchParams.get('sort') ?? 'newest';
  const hasFilters = activeColors.length > 0 || activeSizes.length > 0 || Boolean(activeCategory);

  return (
    <aside className="space-y-8" aria-label="Filters">
      <div>
        <label
          htmlFor="product-sort"
          className="text-caelens-ink/50 block text-xs tracking-[0.2em] uppercase"
        >
          Sort
        </label>
        <select
          id="product-sort"
          value={activeSort}
          onChange={(event) => apply((params) => params.set('sort', event.target.value))}
          className="border-caelens-ink/15 text-caelens-ink focus:border-caelens-ink/40 mt-3 w-full rounded-xl border bg-white/60 px-3 py-2.5 text-sm focus:outline-none"
        >
          {SORTS.map((sort) => (
            <option key={sort.value} value={sort.value}>
              {sort.label}
            </option>
          ))}
        </select>
      </div>

      {categories && !lockedCategory && (
        <fieldset>
          <legend className="text-caelens-ink/50 text-xs tracking-[0.2em] uppercase">
            Category
          </legend>
          <ul className="mt-3 space-y-1">
            {categories.map((category) => (
              <li key={category.slug}>
                <button
                  type="button"
                  onClick={() =>
                    apply((params) => {
                      if (activeCategory === category.slug) params.delete('category');
                      else params.set('category', category.slug);
                    })
                  }
                  aria-pressed={activeCategory === category.slug}
                  className={cn(
                    'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm transition-colors',
                    activeCategory === category.slug
                      ? 'bg-caelens-ink/8 text-caelens-ink font-medium'
                      : 'text-caelens-ink/65 hover:text-caelens-ink',
                  )}
                >
                  {category.name}
                  <span className="text-caelens-ink/35 text-xs">{category.productCount}</span>
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {options.colors.length > 0 && (
        <fieldset>
          <legend className="text-caelens-ink/50 text-xs tracking-[0.2em] uppercase">Colour</legend>
          <ul className="mt-3 flex flex-wrap gap-2">
            {options.colors.map((color) => {
              const isOn = activeColors.includes(color.slug);
              return (
                <li key={color.slug}>
                  <button
                    type="button"
                    onClick={() => toggle('colors', color.slug)}
                    aria-pressed={isOn}
                    title={color.name}
                    className={cn(
                      'rounded-pill flex items-center gap-2 border px-3 py-1.5 text-xs transition-colors',
                      isOn
                        ? 'border-caelens-ink bg-caelens-ink text-caelens-cream'
                        : 'border-caelens-ink/15 text-caelens-ink/70 hover:border-caelens-ink/40',
                    )}
                  >
                    <span
                      aria-hidden
                      className="size-3 rounded-full ring-1 ring-black/15"
                      style={{ backgroundColor: color.hexCode }}
                    />
                    {color.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {options.sizes.length > 0 && (
        <fieldset>
          <legend className="text-caelens-ink/50 text-xs tracking-[0.2em] uppercase">Size</legend>
          <ul className="mt-3 flex flex-wrap gap-2">
            {options.sizes.map((size) => {
              const isOn = activeSizes.includes(size);
              return (
                <li key={size}>
                  <button
                    type="button"
                    onClick={() => toggle('sizes', size)}
                    aria-pressed={isOn}
                    className={cn(
                      'min-w-11 rounded-lg border px-3 py-1.5 text-xs transition-colors',
                      isOn
                        ? 'border-caelens-ink bg-caelens-ink text-caelens-cream'
                        : 'border-caelens-ink/15 text-caelens-ink/70 hover:border-caelens-ink/40',
                    )}
                  >
                    {size}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {options.priceRange.max > 0 && (
        <p className="text-caelens-ink/45 text-xs">
          Prices from {formatPaise(options.priceRange.min)} to {formatPaise(options.priceRange.max)}
          .
        </p>
      )}

      {hasFilters && (
        <button
          type="button"
          onClick={() =>
            apply((params) => {
              params.delete('colors');
              params.delete('sizes');
              if (!lockedCategory) params.delete('category');
            })
          }
          className="text-caelens-ink/60 hover:text-caelens-ink inline-flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
        >
          <X className="size-3.5" />
          Clear filters
        </button>
      )}
    </aside>
  );
}

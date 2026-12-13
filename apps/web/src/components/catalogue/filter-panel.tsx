'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { formatPaise } from '@caelens/shared';

import type { CategorySummary, FilterOptions } from '@/features/catalogue/types';
import { Button } from '@/components/ui/button';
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
  /** How many pieces the current filters leave. */
  total,
}: {
  total: number;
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

  const [open, setOpen] = useState(false);

  // Escape closes the drawer, and the page behind does not scroll under it.
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeColors = selected('colors');
  const activeSizes = selected('sizes');
  const activeCategory = searchParams.get('category');
  const activeSort = searchParams.get('sort') ?? 'newest';
  // A category fixed by the route is not a filter the shopper chose.
  const applied =
    activeColors.length + activeSizes.length + (activeCategory && !lockedCategory ? 1 : 0);
  const hasFilters = applied > 0;

  const clear = () =>
    apply((params) => {
      params.delete('colors');
      params.delete('sizes');
      if (!lockedCategory) params.delete('category');
    });

  return (
    <div className="border-caelens-line mb-10 border-y">
      <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-4 px-5 lg:px-12">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          className="eyebrow flex items-center gap-2.5 py-4"
        >
          <SlidersHorizontal className="size-3.5" strokeWidth={1.4} aria-hidden />
          Filter{hasFilters && ` (${applied})`}
        </button>

        <div className="flex items-center gap-2">
          <label htmlFor="product-sort" className="eyebrow text-caelens-muted">
            Sort
          </label>
          <select
            id="product-sort"
            value={activeSort}
            onChange={(event) => apply((params) => params.set('sort', event.target.value))}
            className="bg-caelens-bg text-caelens-ink cursor-pointer py-4 text-xs"
          >
            {SORTS.map((sort) => (
              <option key={sort.value} value={sort.value}>
                {sort.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[60]">
            <m.button
              type="button"
              aria-label="Close the filters"
              onClick={() => setOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/40"
            />

            <m.aside
              role="dialog"
              aria-modal="true"
              aria-label="Filters"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              className="bg-caelens-bg absolute inset-y-0 left-0 flex w-full max-w-sm flex-col"
            >
              <header className="border-caelens-line flex items-center justify-between border-b px-6 py-4">
                <h2 className="eyebrow">Filter</h2>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setOpen(false)}
                  aria-label="Close the filters"
                  className="flex size-9 items-center justify-center"
                >
                  <X className="size-5" strokeWidth={1.3} />
                </button>
              </header>

              <div className="flex-1 space-y-10 overflow-y-auto px-6 py-8">
                {categories && !lockedCategory && (
                  <fieldset>
                    <legend className="eyebrow">Category</legend>
                    <ul className="mt-4 space-y-1">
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
                              'flex w-full items-center justify-between border-b py-2.5 text-left text-sm transition-colors',
                              activeCategory === category.slug
                                ? 'border-caelens-ink text-caelens-ink'
                                : 'text-caelens-muted hover:text-caelens-ink border-transparent',
                            )}
                          >
                            {category.name}
                            <span className="text-caelens-muted text-xs">
                              {category.productCount}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                )}

                {options.colors.length > 0 && (
                  <fieldset>
                    <legend className="eyebrow">Colour</legend>
                    <ul className="mt-4 flex flex-wrap gap-2">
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
                                'flex items-center gap-2 border px-3 py-2 text-xs transition-colors',
                                isOn
                                  ? 'border-caelens-ink bg-caelens-ink text-caelens-light'
                                  : 'border-caelens-line text-caelens-muted hover:border-caelens-ink/40',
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
                    <legend className="eyebrow">Size</legend>
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {options.sizes.map((size) => {
                        const isOn = activeSizes.includes(size);
                        return (
                          <li key={size}>
                            <button
                              type="button"
                              onClick={() => toggle('sizes', size)}
                              aria-pressed={isOn}
                              className={cn(
                                'min-w-12 border px-3 py-2.5 text-xs transition-colors',
                                isOn
                                  ? 'border-caelens-ink bg-caelens-ink text-caelens-light'
                                  : 'border-caelens-line text-caelens-muted hover:border-caelens-ink/40',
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
                  <p className="text-caelens-muted text-xs">
                    Prices from {formatPaise(options.priceRange.min)} to{' '}
                    {formatPaise(options.priceRange.max)}.
                  </p>
                )}
              </div>

              <footer className="border-caelens-line space-y-4 border-t px-6 py-5">
                <Button type="button" className="w-full" onClick={() => setOpen(false)}>
                  View {total} {total === 1 ? 'piece' : 'pieces'}
                </Button>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clear}
                    className="eyebrow link-rule text-caelens-muted mx-auto block"
                  >
                    Clear filters
                  </button>
                )}
              </footer>
            </m.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

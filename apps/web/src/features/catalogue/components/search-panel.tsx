'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { formatPaise } from '@caelens/shared';

import type { Paginated, ProductCard } from '@/features/catalogue/types';
import { apiFetch } from '@/lib/api-client';
import { demoPhoto } from '@/lib/demo-photos';

/** Enough to choose from without pushing past the fold. */
const MAX_RESULTS = 5;
/** One letter matches nearly everything. */
const MIN_LETTERS = 2;
/** A pause in typing, so the API is asked once per word rather than per key. */
const TYPING_PAUSE_MS = 300;

interface Found {
  term: string;
  items: ProductCard[];
  total: number;
  failed: boolean;
}

/** The header's search box, with matching pieces listed under it as you type. */
export function SearchPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const term = query.trim();
  const searching = term.length >= MIN_LETTERS;

  useEffect(() => {
    if (term.length < MIN_LETTERS) return;

    // An answer to something already typed over is dropped.
    let stale = false;
    const timer = setTimeout(() => {
      apiFetch<Paginated<ProductCard>>(
        `products?q=${encodeURIComponent(term)}&pageSize=${MAX_RESULTS}`,
      )
        .then((page) => {
          if (!stale) {
            setFound({ term, items: page.items, total: page.meta.totalItems, failed: false });
          }
        })
        .catch(() => {
          if (!stale) setFound({ term, items: [], total: 0, failed: true });
        });
    }, TYPING_PAUSE_MS);

    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [term]);

  const allResults = term ? `/shop?q=${encodeURIComponent(term)}` : '/shop';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onClose();
    router.push(allResults);
  }

  // The last answer stays on screen while the next one is on its way, but a
  // "nothing found" is only said about what is actually in the box.
  const items = searching ? (found?.items ?? []) : [];
  const answered = searching && found?.term === term;
  const message = !answered
    ? null
    : found.failed
      ? 'Search is not responding. Please try again.'
      : found.items.length === 0
        ? `Nothing found for “${term}”.`
        : null;

  return (
    <div className="mx-auto w-full max-w-3xl px-5">
      <form role="search" onSubmit={submit} className="flex items-center gap-4 py-6">
        <Search className="size-4 shrink-0" strokeWidth={1.3} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoFocus
          autoComplete="off"
          maxLength={80}
          aria-label="Search for a product"
          placeholder="Search"
          className="placeholder:text-caelens-muted border-caelens-line focus:border-caelens-ink w-full border-b bg-transparent py-2 text-base focus:outline-none [&::-webkit-search-cancel-button]:grayscale"
        />
        <button type="submit" className="eyebrow link-rule shrink-0">
          Search
        </button>
      </form>

      <p role="status" className="sr-only">
        {answered && items.length > 0 ? `${found.total} products found` : ''}
      </p>

      {message && <p className="text-caelens-muted pb-6 text-sm">{message}</p>}

      {items.length > 0 && (
        <div className="max-h-[calc(100svh-var(--header-h)-6rem)] overflow-y-auto pb-6">
          <ul className="border-caelens-line border-t">
            {items.map((product) => (
              <li key={product.id} className="border-caelens-line border-b">
                <Link
                  href={`/products/${product.slug}`}
                  onClick={onClose}
                  className="flex items-center gap-4 py-3 transition-opacity hover:opacity-60"
                >
                  <span className="bg-caelens-surface relative aspect-[2/3] w-12 shrink-0 overflow-hidden">
                    <Image
                      src={
                        product.primaryImage?.url ?? demoPhoto(product.name, product.category.slug)
                      }
                      alt=""
                      fill
                      sizes="48px"
                      className="object-cover"
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm">{product.name}</span>
                  <span className="flex shrink-0 items-baseline gap-2 text-sm">
                    {product.compareAtPrice && (
                      <span className="text-caelens-muted line-through">
                        {formatPaise(product.compareAtPrice)}
                      </span>
                    )}
                    {formatPaise(product.price)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {found && found.total > items.length && (
            <Link
              href={allResults}
              onClick={onClose}
              className="eyebrow link-rule mt-4 inline-block"
            >
              View all results
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

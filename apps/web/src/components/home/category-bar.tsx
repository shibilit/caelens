'use client';

import Link from 'next/link';
import { useState } from 'react';

import { CATEGORY_CHIPS } from '@/data/storefront-placeholders';
import { cn } from '@/lib/utils';

/**
 * Category rail that straddles the bottom edge of the hero.
 * M3 replaces the chip list with the real category tree from the API.
 */
export function CategoryBar() {
  const [active, setActive] = useState('all');

  return (
    <nav
      aria-label="Shop by category"
      className="relative z-30 mx-auto -mt-24 w-full max-w-[1600px] px-6 lg:px-20"
    >
      <ul className="rounded-pill bg-caelens-surface/75 mx-auto flex w-fit max-w-full [scrollbar-width:none] items-center gap-1 overflow-x-auto border border-white/10 p-2 backdrop-blur-xl [&::-webkit-scrollbar]:hidden">
        {CATEGORY_CHIPS.map(({ id, label, icon: Icon, href }) => {
          const isActive = id === active;

          return (
            <li key={id}>
              <Link
                href={href}
                onClick={() => setActive(id)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'rounded-pill flex items-center gap-2 px-5 py-2.5 text-sm whitespace-nowrap transition-colors duration-300',
                  isActive
                    ? 'bg-caelens-cream text-caelens-ink font-medium'
                    : 'text-caelens-cream/70 hover:bg-white/5 hover:text-white',
                )}
              >
                <Icon className="size-4" strokeWidth={1.5} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

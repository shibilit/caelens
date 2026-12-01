'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Footprints,
  Glasses,
  Layers,
  Shirt,
  ShoppingBag,
  Sparkles,
  Wind,
  type LucideIcon,
} from 'lucide-react';

import type { CategorySummary } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

/**
 * Icons are chosen per category slug. A category the shop adds later simply
 * falls back to the generic one rather than breaking the rail.
 */
const ICONS: Record<string, LucideIcon> = {
  shirts: Shirt,
  't-shirts': Shirt,
  trousers: Footprints,
  pants: Footprints,
  jackets: Wind,
  hoodies: Layers,
  shorts: ShoppingBag,
  accessories: Glasses,
};

export function CategoryBar({ categories }: { categories: CategorySummary[] }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Shop by category"
      className="relative z-30 mx-auto -mt-24 w-full max-w-[1600px] px-6 lg:px-20"
    >
      <ul className="rounded-pill bg-caelens-surface/75 mx-auto flex w-fit max-w-full [scrollbar-width:none] items-center gap-1 overflow-x-auto border border-white/10 p-2 backdrop-blur-xl [&::-webkit-scrollbar]:hidden">
        <li>
          <Link
            href="/shop"
            aria-current={pathname === '/shop' ? 'page' : undefined}
            className={cn(
              'rounded-pill flex items-center gap-2 px-5 py-2.5 text-sm whitespace-nowrap transition-colors duration-300',
              pathname === '/shop'
                ? 'bg-caelens-cream text-caelens-ink font-medium'
                : 'text-caelens-cream/70 hover:bg-white/5 hover:text-white',
            )}
          >
            <Sparkles className="size-4" strokeWidth={1.5} aria-hidden />
            All
          </Link>
        </li>

        {categories.map((category) => {
          const Icon = ICONS[category.slug] ?? Sparkles;
          const href = `/collections/${category.slug}`;
          const isActive = pathname === href;

          return (
            <li key={category.id}>
              <Link
                href={href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'rounded-pill flex items-center gap-2 px-5 py-2.5 text-sm whitespace-nowrap transition-colors duration-300',
                  isActive
                    ? 'bg-caelens-cream text-caelens-ink font-medium'
                    : 'text-caelens-cream/70 hover:bg-white/5 hover:text-white',
                )}
              >
                <Icon className="size-4" strokeWidth={1.5} aria-hidden />
                {category.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

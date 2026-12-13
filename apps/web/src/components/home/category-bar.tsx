'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import type { CategorySummary } from '@/features/catalogue/types';

export function CategoryBar({ categories }: { categories: CategorySummary[] }) {
  const pathname = usePathname();
  const items = [
    { href: '/shop', label: 'All' },
    ...categories.map((category) => ({
      href: `/collections/${category.slug}`,
      label: category.name,
    })),
  ];

  return (
    <nav aria-label="Shop by category" className="mx-auto w-full max-w-[1600px] px-5 lg:px-12">
      <ul className="flex [scrollbar-width:none] justify-start gap-8 overflow-x-auto py-7 sm:justify-center lg:gap-14 [&::-webkit-scrollbar]:hidden">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={pathname === item.href ? 'page' : undefined}
              className="eyebrow link-line block whitespace-nowrap"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

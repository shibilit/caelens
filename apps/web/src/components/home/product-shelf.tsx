import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { ProductCard } from '@/components/catalogue/product-card';
import type { ProductCard as ProductCardData } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

/** A titled row of product cards on the homepage, with a link to see more. */
export function ProductShelf({
  id,
  title,
  subtitle,
  href,
  products,
  empty,
  className,
}: {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  products: ProductCardData[];
  /** Shown when there are no products. */
  empty: string;
  className?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={cn('bg-caelens-light text-caelens-ink relative z-10 pt-28 pb-24', className)}
    >
      <div className="mx-auto grid w-full max-w-[1600px] grid-cols-1 gap-10 px-6 lg:grid-cols-[260px_1fr] lg:gap-14 lg:px-20">
        <header className="lg:pt-6">
          <h2
            id={`${id}-heading`}
            className="text-caelens-ink text-4xl font-semibold tracking-tight lg:text-5xl"
          >
            {title}
          </h2>
          <p className="text-caelens-ink/55 mt-3 text-sm">{subtitle}</p>
          <Link
            href={href}
            className="group text-caelens-ink mt-6 inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
          >
            View All
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </header>

        {products.length === 0 ? (
          <p className="text-caelens-ink/50 text-sm">{empty}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
            {products.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

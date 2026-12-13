import Link from 'next/link';

import { ProductCard } from '@/components/catalogue/product-card';
import { Reveal } from '@/components/motion/reveal';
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
  subtitle?: string;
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
      className={cn('scroll-mt-[var(--header-h)] py-16 lg:py-24', className)}
    >
      <div className="mx-auto w-full max-w-[1600px] px-3 lg:px-12">
        <Reveal>
          <header className="mb-8 flex items-end justify-between gap-6 px-1 lg:mb-10 lg:px-0">
            <div>
              <h2
                id={`${id}-heading`}
                className="caps text-2xl tracking-tight uppercase lg:text-[34px]"
              >
                {title}
              </h2>
              {subtitle && <p className="text-caelens-muted mt-2 text-sm">{subtitle}</p>}
            </div>
            <Link href={href} className="link-line shrink-0 text-sm">
              View all
            </Link>
          </header>
        </Reveal>

        {products.length === 0 ? (
          <p className="text-caelens-muted px-1 text-sm">{empty}</p>
        ) : (
          <Reveal variant="stagger">
            <ul className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
              {products.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} quiet />
                </li>
              ))}
            </ul>
          </Reveal>
        )}
      </div>
    </section>
  );
}

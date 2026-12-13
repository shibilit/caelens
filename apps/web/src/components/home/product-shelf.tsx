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
      className={cn('scroll-mt-[var(--header-h)] py-16 lg:py-24', className)}
    >
      <div className="mx-auto w-full max-w-[1600px] px-3 lg:px-12">
        <Reveal>
          <header className="mb-10 flex items-end justify-between gap-6 px-2 lg:mb-14 lg:px-0">
            <div>
              <h2 id={`${id}-heading`} className="text-3xl lg:text-5xl">
                {title}
              </h2>
              <p className="text-caelens-muted mt-3 text-sm">{subtitle}</p>
            </div>
            <Link href={href} className="eyebrow link-rule shrink-0">
              View All
            </Link>
          </header>
        </Reveal>

        {products.length === 0 ? (
          <p className="text-caelens-muted px-2 text-sm">{empty}</p>
        ) : (
          <Reveal variant="stagger">
            <ul className="grid grid-cols-2 gap-x-3 gap-y-10 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-5">
              {products.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          </Reveal>
        )}
      </div>
    </section>
  );
}

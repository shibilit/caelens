import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { ProductCard } from '@/components/home/product-card';
import { NEW_ARRIVALS } from '@/data/storefront-placeholders';

export function NewArrivals() {
  return (
    <section
      id="new-arrivals"
      aria-labelledby="new-arrivals-heading"
      className="bg-caelens-light text-caelens-ink relative z-10 pt-28 pb-24"
    >
      <div className="mx-auto grid w-full max-w-[1600px] grid-cols-1 gap-10 px-6 lg:grid-cols-[260px_1fr] lg:gap-14 lg:px-20">
        <header className="lg:pt-6">
          <h2
            id="new-arrivals-heading"
            className="text-caelens-ink text-4xl font-semibold tracking-tight lg:text-5xl"
          >
            New Arrivals
          </h2>
          <p className="text-caelens-ink/55 mt-3 text-sm">Fresh styles, just in.</p>
          <Link
            href="/shop?sort=newest"
            className="group text-caelens-ink mt-6 inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
          >
            View All
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </header>

        <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
          {NEW_ARRIVALS.map((product) => (
            <li key={product.id}>
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

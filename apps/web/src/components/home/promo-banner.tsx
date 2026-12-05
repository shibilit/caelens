import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { formatPaise } from '@caelens/shared';

import { ApplyCouponButton } from '@/features/cart/components/apply-coupon-button';
import type { FeaturedCoupon } from '@/features/catalogue/types';

/**
 * The offer the shop has chosen to advertise, from the dashboard's coupons.
 *
 * Nothing is shown unless a coupon is chosen and live, so the banner never
 * advertises a code the bag would refuse. The terms printed here are the
 * coupon's own; the bag applies them.
 */
export function PromoBanner({ coupon }: { coupon: FeaturedCoupon | null }) {
  if (!coupon) return null;

  const terms = [
    coupon.minSubtotalPaise > 0
      ? `On orders of ${formatPaise(coupon.minSubtotalPaise)} or more`
      : null,
    coupon.endsAt
      ? `Ends ${new Date(coupon.endsAt).toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: 'numeric',
          month: 'long',
        })}`
      : null,
  ].filter(Boolean);

  return (
    <section
      aria-labelledby="offer-heading"
      className="bg-caelens-light text-caelens-ink relative z-10 pb-24"
    >
      <div className="mx-auto w-full max-w-[1600px] px-6 lg:px-20">
        <div className="border-caelens-gold/50 bg-caelens-gold/8 grid gap-8 rounded-3xl border px-8 py-10 lg:grid-cols-[1fr_auto] lg:items-center lg:px-14 lg:py-12">
          <div>
            <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Offer</p>
            <h2
              id="offer-heading"
              className="mt-4 text-3xl font-semibold tracking-tight lg:text-4xl"
            >
              {coupon.description}
            </h2>
            <p className="text-caelens-ink/60 mt-3 text-sm">
              Use code{' '}
              <span className="border-caelens-ink/30 text-caelens-ink rounded-md border border-dashed px-2 py-0.5 font-mono tracking-wider">
                {coupon.code}
              </span>{' '}
              in your bag.
              {terms.length > 0 && <span className="mt-2 block">{terms.join(' · ')}.</span>}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <ApplyCouponButton code={coupon.code} />
            <Link
              href="/shop"
              className="group inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
            >
              Shop now
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

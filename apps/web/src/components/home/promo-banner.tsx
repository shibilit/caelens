import Link from 'next/link';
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
    <section aria-labelledby="offer-heading" className="bg-caelens-surface px-5 py-20 text-center">
      <p className="eyebrow text-caelens-muted">Offer</p>
      <h2 id="offer-heading" className="mx-auto mt-5 max-w-3xl text-3xl lg:text-5xl">
        {coupon.description}
      </h2>
      <p className="text-caelens-muted mt-5 text-sm">
        Use code{' '}
        <span className="border-caelens-ink text-caelens-ink border-b pb-0.5 tracking-[0.18em]">
          {coupon.code}
        </span>{' '}
        in your bag.
        {terms.length > 0 && <span className="mt-2 block">{terms.join(' · ')}.</span>}
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-8">
        <ApplyCouponButton code={coupon.code} />
        <Link href="/shop" className="eyebrow link-rule">
          Shop now
        </Link>
      </div>
    </section>
  );
}

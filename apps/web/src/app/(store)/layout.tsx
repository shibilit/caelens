import type { ReactNode } from 'react';
import { RETURN_WINDOW_DAYS } from '@caelens/shared';

import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { MotionProvider } from '@/components/motion/motion-provider';
import { CartDrawer } from '@/features/cart/components/cart-drawer';
import { fetchCategories, fetchFeaturedCoupon } from '@/features/catalogue/api';

/** Storefront chrome. The dashboard and the auth pages deliberately skip it. */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const [offer, categories] = await Promise.all([fetchFeaturedCoupon(), fetchCategories()]);

  // The announcement line only ever says something true: the offer the shop is
  // advertising from its dashboard, otherwise the return window.
  const announcement = offer
    ? `${offer.description} · Code ${offer.code}`
    : `Returns within ${RETURN_WINDOW_DAYS} days of delivery`;

  return (
    <MotionProvider>
      <SiteHeader
        announcement={announcement}
        categories={categories
          .filter((category) => category.isActive)
          .map(({ name, slug }) => ({ name, slug }))}
      />
      {children}
      <SiteFooter />
      {/* Rendered once for the whole storefront, so the bag survives
          navigation between pages. */}
      <CartDrawer />
    </MotionProvider>
  );
}

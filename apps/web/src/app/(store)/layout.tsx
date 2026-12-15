import type { ReactNode } from 'react';
import { RETURN_WINDOW_DAYS } from '@caelens/shared';

import { SiteFooter } from '@/components/layout/site-footer';
import { MobileDock } from '@/components/layout/mobile-dock';
import { SiteHeader } from '@/components/layout/site-header';
import { MotionProvider } from '@/components/motion/motion-provider';
import { CartDrawer } from '@/features/cart/components/cart-drawer';
import {
  fetchAnnouncement,
  fetchFeaturedCoupon,
  fetchShopCategories,
} from '@/features/catalogue/api';

/** Storefront chrome. The dashboard and the auth pages deliberately skip it. */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const [custom, offer, categories] = await Promise.all([
    fetchAnnouncement(),
    fetchFeaturedCoupon(),
    fetchShopCategories(),
  ]);

  // The line above the menu only ever says something the owner set up: first
  // an announcement from the dashboard, then the coupon chosen for the
  // homepage, and failing both the return window.
  const announcement = custom
    ? { text: custom.message, href: custom.linkUrl }
    : offer
      ? { text: `${offer.description} · Code ${offer.code}`, href: null }
      : { text: `Returns within ${RETURN_WINDOW_DAYS} days of delivery`, href: null };

  return (
    <MotionProvider>
      <SiteHeader
        announcement={announcement}
        categories={categories.map(({ name, slug }) => ({ name, slug }))}
      />
      {children}
      <SiteFooter categories={categories} />
      <MobileDock />
      {/* Rendered once for the whole storefront, so the bag survives
          navigation between pages. */}
      <CartDrawer />
    </MotionProvider>
  );
}

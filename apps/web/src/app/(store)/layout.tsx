import type { ReactNode } from 'react';

import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { CartDrawer } from '@/features/cart/components/cart-drawer';

/** Storefront chrome. The dashboard and the auth pages deliberately skip it. */
export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      {children}
      <SiteFooter />
      {/* Rendered once for the whole storefront, so the bag survives
          navigation between pages. */}
      <CartDrawer />
    </>
  );
}

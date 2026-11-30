/** Public storefront routes. Keep in sync with apps/web/src/app. */
export const STORE_ROUTES = {
  home: '/',
  shop: '/shop',
  collection: (slug: string) => `/collections/${slug}`,
  product: (slug: string) => `/products/${slug}`,
  cart: '/cart',
  checkout: '/checkout',
  account: '/account',
  trackOrder: '/track-order',
} as const;

/** Admin dashboard routes. */
export const ADMIN_ROUTES = {
  root: '/admin',
  products: '/admin/products',
  orders: '/admin/orders',
  suppliers: '/admin/suppliers',
  homepage: '/admin/homepage',
} as const;

/** Versioned API prefix shared by the API and every client. */
export const API_PREFIX = 'api/v1' as const;

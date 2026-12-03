import type { MetadataRoute } from 'next';

import { siteUrl } from '@/lib/env';

/**
 * What crawlers may visit.
 *
 * Private and transactional pages are excluded: the dashboard, accounts,
 * checkout, the bag and individual order pages. robots.txt is a request, not
 * a lock — those pages are protected by authentication or by an unguessable
 * token, and also carry `noindex` — but it keeps them out of search results
 * and stops crawlers spending their budget on them.
 *
 * Anywhere that is not production gets a blanket disallow, so a staging
 * deployment can never be indexed as a second copy of the shop.
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl.replace(/\/$/, '');
  const isProduction = process.env.NEXT_PUBLIC_APP_ENV === 'production';

  if (!isProduction) {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/account',
          '/checkout',
          '/cart',
          '/orders/',
          '/login',
          '/register',
          '/forgot-password',
          '/reset-password',
          '/status',
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}

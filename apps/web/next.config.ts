import type { NextConfig } from 'next';
import { join } from 'node:path';

/**
 * Origin of the API, derived from its versioned base URL.
 * Used to proxy uploaded media through this app's own origin.
 */
function apiOrigin(): string {
  const base = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL;
  if (!base) return 'http://localhost:3001';

  try {
    return new URL(base).origin;
  } catch {
    return 'http://localhost:3001';
  }
}

/**
 * The host uploaded media is served from in production, as an image pattern.
 *
 * R2 behind a custom domain (media.caelens.com) is not covered by the r2.dev
 * pattern, and next/image refuses any host it was not told about — so the
 * catalogue would render with every photograph broken. Read from the same
 * public base URL the API writes into image rows.
 */
function mediaPattern(): { protocol: 'https'; hostname: string } | null {
  const base = process.env.NEXT_PUBLIC_MEDIA_BASE_URL;
  if (!base) return null;

  try {
    const url = new URL(base);
    return url.protocol === 'https:' ? { protocol: 'https', hostname: url.hostname } : null;
  } catch {
    return null;
  }
}

const media = mediaPattern();

const nextConfig: NextConfig = {
  // Do not announce which framework the site runs on.
  poweredByHeader: false,

  // A self-contained server for the Docker image (infrastructure/docker). Off
  // elsewhere, so the host that runs `next start` is unaffected. The trace
  // root is the monorepo, because the app imports the shared package.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone' as const, outputFileTracingRoot: join(__dirname, '../..') }
    : {}),

  reactStrictMode: true,
  // `localhost:3000` is often taken by another project's dev server, so the
  // shop is opened at 127.0.0.1. Next blocks dev-only resources (hot reload,
  // and with it hydration) from an origin not listed here, which leaves the
  // page as static HTML: no scroll handlers, no cart, no menus.
  allowedDevOrigins: ['127.0.0.1'],
  // Workspace packages ship TypeScript-friendly CommonJS; Next compiles them
  // with the app so they share the same React and build settings.
  transpilePackages: ['@caelens/shared'],
  images: {
    // Cloudflare R2 serves product imagery, 3D posters and uploaded backdrops
    // in production.
    remotePatterns: [{ protocol: 'https', hostname: '**.r2.dev' }, ...(media ? [media] : [])],
  },

  async rewrites() {
    return [
      // Uploaded media lives on the API's disk in development, but is served
      // through this origin so it is a *local* path to next/image. Next 16
      // refuses to optimise images fetched from local IP addresses, and
      // turning that protection off (dangerouslyAllowLocalIP) to work around
      // it would be the wrong trade. In production R2 serves these over
      // https and this rewrite is simply never hit.
      { source: '/uploads/:path*', destination: `${apiOrigin()}/uploads/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          // Nothing on the site needs the camera, microphone or location.
          // Saying so means an injected script cannot ask for them either.
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com")',
          },
          // HTTPS only, for a year, once the site has been reached over HTTPS.
          // Tied to a production *build*, not to the shop being open: whether
          // visitors are let in has nothing to do with whether the connection
          // is secure. Browsers ignore it over plain http, so a local
          // production build is unaffected; development never sends it.
          ...(process.env.NODE_ENV === 'production'
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;

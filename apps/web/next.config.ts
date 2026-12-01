import type { NextConfig } from 'next';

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

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship TypeScript-friendly CommonJS; Next compiles them
  // with the app so they share the same React and build settings.
  transpilePackages: ['@caelens/shared'],
  images: {
    // Cloudflare R2 serves product imagery, 3D posters and uploaded backdrops
    // in production.
    remotePatterns: [{ protocol: 'https', hostname: '**.r2.dev' }],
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
        ],
      },
    ];
  },
};

export default nextConfig;

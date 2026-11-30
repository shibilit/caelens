import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship TypeScript-friendly CommonJS; Next compiles them
  // with the app so they share the same React and build settings.
  transpilePackages: ['@caelens/shared'],
  // Product imagery and 3D posters are served from Cloudflare R2 (M3 onwards).
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '**.r2.dev' }],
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

import type { Metadata, Viewport } from 'next';
import { Inter, Jost } from 'next/font/google';
import { connection } from 'next/server';

import { Toaster } from '@/components/ui/toast';
import { siteUrl } from '@/lib/env';

import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

const jost = Jost({
  subsets: ['latin'],
  display: 'swap',
  weight: ['300', '400', '500'],
  variable: '--font-jost',
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'CAELENS — Premium Men’s Fashion',
    template: '%s · CAELENS',
  },
  description:
    'CAELENS is a premium men’s fashion label. Shirts, T-shirts and trousers designed for modern everyday wear.',
  openGraph: {
    type: 'website',
    siteName: 'CAELENS',
    locale: 'en_IN',
  },
  // Indexable only in production. A staging or preview deployment is a
  // second copy of the shop, and must never compete with it in search.
  robots:
    process.env.NEXT_PUBLIC_APP_ENV === 'production'
      ? { index: true, follow: true }
      : { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render every page per request. The Content-Security-Policy (proxy.ts)
  // allows only scripts carrying this request's nonce, and a page built
  // ahead of time has no request to take one from: its scripts would all be
  // blocked. Data is still cached — the catalogue and campaign fetches keep
  // their own revalidate windows — so this costs rendering, not API calls.
  await connection();

  return (
    <html lang="en" className={`${inter.variable} ${jost.variable}`} data-scroll-behavior="smooth">
      <body className="bg-caelens-bg text-caelens-cream min-h-dvh font-sans antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}

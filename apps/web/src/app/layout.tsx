import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';

import { siteUrl } from '@/lib/env';

import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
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
  themeColor: '#171411',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="bg-caelens-bg text-caelens-cream min-h-dvh font-sans antialiased">
        {children}
      </body>
    </html>
  );
}

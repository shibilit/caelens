import type { Metadata } from 'next';

import { WishlistContents } from '@/features/wishlist/components/wishlist-contents';

export const metadata: Metadata = {
  title: 'Wishlist',
  robots: { index: false, follow: false },
};

export default function WishlistPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[1600px] px-5 pt-[calc(var(--header-h)+3rem)] pb-24 lg:px-12">
      <header className="mb-12 text-center">
        <h1 className="text-4xl lg:text-5xl">Wishlist</h1>
        <p className="text-caelens-muted mt-3 text-sm">Saved on this device.</p>
      </header>
      <WishlistContents />
    </main>
  );
}

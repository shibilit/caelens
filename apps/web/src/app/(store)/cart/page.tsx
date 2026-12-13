import type { Metadata } from 'next';

import { CartPageContents } from '@/features/cart/components/cart-page-contents';

export const metadata: Metadata = {
  title: 'Your bag',
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-6xl px-5 pt-[calc(var(--header-h)+3rem)] pb-24">
      <h1 className="text-center text-4xl lg:text-5xl">Your bag</h1>
      <div className="mt-12">
        <CartPageContents />
      </div>
    </main>
  );
}

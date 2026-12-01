import type { Metadata } from 'next';

import { CartPageContents } from '@/features/cart/components/cart-page-contents';

export const metadata: Metadata = {
  title: 'Your bag',
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-5xl px-6 pt-32 pb-24">
      <h1 className="text-4xl font-semibold tracking-tight text-white lg:text-5xl">Your bag</h1>
      <div className="mt-12">
        <CartPageContents />
      </div>
    </main>
  );
}

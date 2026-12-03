import type { Metadata } from 'next';

import { TrackOrderForm } from '@/features/checkout/components/track-order-form';

export const metadata: Metadata = {
  title: 'Track your order',
  description: 'Look up a CAELENS order with its number and the email it was sent to.',
};

export default function TrackOrderPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-6 pt-36 pb-24">
      <p className="text-caelens-gold text-[11px] tracking-[0.38em] uppercase">Orders</p>
      <h1 className="mt-4 text-4xl font-semibold text-white">Track your order</h1>
      <p className="text-caelens-cream/55 mt-2 text-sm">
        Enter the order number from your confirmation email, and the address it was sent to.
      </p>

      <div className="mt-12">
        <TrackOrderForm />
      </div>
    </main>
  );
}

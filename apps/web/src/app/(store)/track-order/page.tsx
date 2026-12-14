import type { Metadata } from 'next';

import { TrackOrderForm } from '@/features/checkout/components/track-order-form';

export const metadata: Metadata = {
  title: 'Track your order',
  description: 'Look up a CAELENS order with its number and the email it was sent to.',
};

export default function TrackOrderPage() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-5xl px-6 pt-[calc(var(--header-h)+3rem)] pb-24">
      <TrackOrderForm
        intro={
          <>
            <p className="eyebrow text-caelens-muted">Orders</p>
            <h1 className="mt-4 text-4xl text-white lg:text-5xl">Track your order</h1>
            <p className="text-caelens-muted mt-2 text-sm">
              Enter the order number from your confirmation email, and the address it was sent to.
            </p>
          </>
        }
      />
    </main>
  );
}

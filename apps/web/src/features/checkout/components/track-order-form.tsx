'use client';

import Link from 'next/link';
import { useState, type FormEvent, type ReactNode } from 'react';

import { Alert } from '@/components/ui/alert';
import { looksLikeEmail, markFields, summarise } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { CheckoutError, trackOrder } from '@/features/checkout/client';
import { OrderDetail } from '@/features/checkout/components/order-detail';
import { OrderJourney } from '@/features/checkout/components/order-journey';
import type { Order } from '@/features/checkout/types';

/**
 * Guest order lookup.
 *
 * The order number and the email it was sent to, together — neither is
 * guessable from the other, and the endpoint behind this is rate-limited so
 * the pair cannot be searched for. A wrong number and a wrong email give the
 * same answer, which is what stops it being used to find out which order
 * numbers exist.
 */
export function TrackOrderForm({ intro }: { intro: ReactNode }) {
  const [orderNumber, setOrderNumber] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const problems = {
      orderNumber: !orderNumber.trim() && 'Please enter your order number.',
      contactEmail: !looksLikeEmail(contactEmail.trim()) && 'Please enter your email address.',
    };
    if (!markFields(problems)) {
      setError(summarise(problems));
      return;
    }

    setLooking(true);

    try {
      setOrder(await trackOrder(orderNumber.trim().toUpperCase(), contactEmail.trim()));
    } catch (err) {
      setOrder(null);
      setError(
        err instanceof CheckoutError
          ? err.message
          : 'Could not look that up. Please try again shortly.',
      );
    } finally {
      setLooking(false);
    }
  }

  if (order) {
    return (
      <div className="space-y-8">
        {intro}
        <button
          type="button"
          className="text-caelens-muted hover:text-caelens-cream text-xs transition-colors"
          onClick={() => setOrder(null)}
        >
          ← Look up another order
        </button>

        <OrderDetail
          order={order}
          // Found by number and email, so that is how it is asked for again.
          refresh={() => trackOrder(order.orderNumber, contactEmail.trim())}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-14">
      <div>
        {intro}

        <form onSubmit={onSubmit} className="mt-12 space-y-6">
          {error && <Alert tone="error">{error}</Alert>}

          <Field label="Order number" name="orderNumber" hint="Something like CL-2612-00001.">
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={orderNumber}
                maxLength={24}
                placeholder="CL-2612-00001"
                onChange={(event) => setOrderNumber(event.target.value)}
              />
            )}
          </Field>

          <Field label="Email" name="contactEmail">
            {({ inputId }) => (
              <Input
                id={inputId}
                type="email"
                autoComplete="email"
                value={contactEmail}
                onChange={(event) => setContactEmail(event.target.value)}
              />
            )}
          </Field>

          <Button type="submit" disabled={looking}>
            {looking && <Spinner />}
            Find my order
          </Button>

          <p className="text-caelens-muted text-xs">
            Have an account?{' '}
            <Link href="/account/orders" className="underline">
              Your orders are all in one place
            </Link>
            .
          </p>
        </form>
      </div>

      <OrderJourney />
    </div>
  );
}

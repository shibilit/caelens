'use client';

import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useCallback, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  CheckoutError,
  confirmPayment,
  startPayment,
  verifyPayment,
} from '@/features/checkout/client';

const CHECKOUT_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (response: unknown) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

/** Loads Checkout once, and resolves immediately on every later call. */
function loadCheckout(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.Razorpay) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SCRIPT}"]`);

    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Could not load')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => reject(new Error('Could not load')), { once: true });
    document.body.appendChild(script);
  });
}

/**
 * Pays for an order that is waiting for payment.
 *
 * The gateway's own form collects the card or UPI details — they never touch
 * this page, which is the point: CAELENS cannot store a card number it has
 * never seen.
 *
 * What comes back from Checkout is reported to the server, but it is not what
 * settles the order. The server verifies the signature, re-reads the payment
 * from the gateway, and would settle the order from the webhook even if this
 * browser closed the moment after paying. So a shopper who loses their
 * connection here still gets the order they paid for.
 */
export function PayNow({
  orderNumber,
  amountPaise,
  trackingToken,
  contactEmail,
}: {
  orderNumber: string;
  amountPaise: number;
  /** A guest's link token, which shows the order is theirs. */
  trackingToken?: string;
  contactEmail?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  /**
   * Asks the server to look for a payment, for the shopper who paid and is
   * still looking at "unpaid" — a dropped connection, a closed tab, a slow
   * bank. The server asks the payment provider; nothing here says it was paid.
   */
  const check = useCallback(async () => {
    setError(null);
    setNotice(null);
    setChecking(true);

    try {
      const result = await verifyPayment(orderNumber, { trackingToken, contactEmail });

      if (result.status === 'PAID') {
        setNotice('We found your payment. Your order is confirmed.');
        router.refresh();
      } else if (result.orderStatus === 'CANCELLED') {
        setNotice('This order was cancelled, and any payment received is being refunded.');
        router.refresh();
      } else {
        setNotice(
          'We have not received a payment for this order yet. If money has left your account, it is not lost: ' +
            'give it a few minutes and check again, or write to us with your order number.',
        );
      }
    } catch (err) {
      setError(
        err instanceof CheckoutError
          ? err.message
          : 'Could not check your payment just now. Please try again in a moment.',
      );
    } finally {
      setChecking(false);
    }
  }, [orderNumber, trackingToken, contactEmail, router]);

  const pay = useCallback(async () => {
    setError(null);
    setNotice(null);
    setBusy(true);

    try {
      const [session] = await Promise.all([
        startPayment(orderNumber, { trackingToken, contactEmail }),
        loadCheckout(),
      ]);

      if (!window.Razorpay) throw new Error('Checkout did not load');

      const checkout = new window.Razorpay({
        key: session.keyId,
        order_id: session.gatewayOrderId,
        amount: session.amountPaise,
        currency: session.currency,
        name: 'CAELENS',
        description: `Order ${session.orderNumber}`,
        prefill: { email: session.contactEmail, contact: session.contactPhone },
        theme: { color: '#111111' },

        handler: (response: RazorpayResponse) => {
          void (async () => {
            try {
              // The order id is deliberately not sent: the server uses the one
              // it stored, so a caller cannot supply a matched pair.
              await confirmPayment({
                orderNumber: session.orderNumber,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              });

              setNotice('Payment received. Your order is confirmed.');
              router.refresh();
            } catch {
              // The money may well have left. Say so rather than implying the
              // payment failed — and go and look, rather than wait for the
              // webhook: the answer comes from the payment provider either way.
              try {
                const found = await verifyPayment(session.orderNumber, {
                  trackingToken,
                  contactEmail,
                });

                setNotice(
                  found.status === 'PAID'
                    ? 'Payment received. Your order is confirmed.'
                    : 'Your payment went through, but we could not confirm it here. It will appear on this page shortly.',
                );
              } catch {
                setNotice(
                  'Your payment went through, but we could not confirm it here. ' +
                    'It will appear on this page shortly.',
                );
              }

              router.refresh();
            } finally {
              setBusy(false);
            }
          })();
        },

        modal: {
          ondismiss: () => {
            setBusy(false);
            setNotice('Payment cancelled. Your order is still waiting.');
          },
        },
      });

      checkout.on('payment.failed', () => {
        setBusy(false);
        setError('That payment did not go through. Nothing has been charged — try again.');
      });

      checkout.open();
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof CheckoutError
          ? err.message
          : 'Could not open the payment form. Please try again.',
      );
    }
  }, [orderNumber, trackingToken, contactEmail, router]);

  return (
    <div className="space-y-3">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="info">{notice}</Alert>}

      <Button className="w-full" disabled={busy || checking} onClick={() => void pay()}>
        {busy ? <Spinner /> : <Lock className="size-4" aria-hidden />}
        Pay {formatPaise(amountPaise)}
      </Button>

      <Button
        variant="outline"
        className="w-full"
        disabled={busy || checking}
        onClick={() => void check()}
      >
        {checking && <Spinner />}I have already paid — check my payment
      </Button>

      <p className="text-caelens-muted text-center text-[11px]">
        Card and UPI details go straight to our payment provider. We never see them.
      </p>
    </div>
  );
}

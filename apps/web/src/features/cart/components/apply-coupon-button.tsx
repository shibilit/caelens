'use client';

import Link from 'next/link';
import { Check } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useCart } from '../store';

/**
 * Puts a code in the bag, so a shopper never has to copy it. The bag works
 * out what it is worth, and says why if it does not apply yet.
 */
export function ApplyCouponButton({ code }: { code: string }) {
  const hydrated = useCart((state) => state.hydrated);
  const applied = useCart((state) => state.couponCode === code);
  const setCoupon = useCart((state) => state.setCoupon);

  // Until the saved bag is read, the server and browser would disagree.
  if (hydrated && applied) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm" role="status">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Check className="text-caelens-gold size-4" aria-hidden />
          Added to your bag
        </span>
        <Link href="/cart" className="underline underline-offset-4">
          View bag
        </Link>
      </p>
    );
  }

  return (
    <Button disabled={!hydrated} onClick={() => setCoupon(code)}>
      Use this code
    </Button>
  );
}

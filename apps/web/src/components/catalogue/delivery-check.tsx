'use client';

import { MapPin } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatPaise } from '@caelens/shared';

import { Spinner } from '@/components/ui/spinner';
import { arrivalBetween } from '@/features/catalogue/delivery-dates';
import { apiFetch } from '@/lib/api-client';

interface Quote {
  serviceable: boolean;
  feePaise: number;
  freeAbovePaise: number | null;
  codAvailable: boolean;
  codFeePaise: number;
  minDays: number;
  maxDays: number;
  express: { extraPaise: number; minDays: number; maxDays: number } | null;
}

const PIN = /^[1-9][0-9]{5}$/;

/** "Will it reach me, and when?", answered before anything goes in the bag. */
export function DeliveryCheck() {
  const [pin, setPin] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    setQuote(null);

    if (!PIN.test(pin)) {
      setProblem('Please enter a 6-digit PIN code.');
      return;
    }

    setChecking(true);
    try {
      setQuote(await apiFetch<Quote>(`shipping/quote?postalCode=${pin}`));
    } catch {
      setProblem('Could not check that just now. Please try again.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="border-caelens-line border-t pt-5">
      <form onSubmit={check} className="flex items-center gap-3" noValidate>
        <MapPin className="size-4 shrink-0" strokeWidth={1.3} aria-hidden />
        <input
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/[^0-9]/g, ''))}
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          aria-label="Your PIN code, to check delivery"
          aria-invalid={problem ? true : undefined}
          placeholder="Check delivery: PIN code"
          className="border-caelens-line focus:border-caelens-ink placeholder:text-caelens-muted min-w-0 flex-1 border-b bg-transparent py-2 text-sm focus:outline-none aria-[invalid=true]:border-red-600"
        />
        <button type="submit" disabled={checking} className="eyebrow link-rule shrink-0">
          {checking ? <Spinner className="size-3.5" label="Checking" /> : 'Check'}
        </button>
      </form>

      <div role="status" className="mt-3 space-y-1 text-xs">
        {problem && <p className="text-red-300">{problem}</p>}

        {quote && !quote.serviceable && <p>We cannot deliver to {pin} yet.</p>}

        {quote?.serviceable && (
          <>
            <p className="text-sm font-medium">
              Get it {arrivalBetween(quote.minDays, quote.maxDays)}
            </p>
            <p className="text-caelens-muted">
              {quote.feePaise === 0 ? 'Free delivery' : `Delivery ${formatPaise(quote.feePaise)}`}
              {quote.feePaise > 0 && quote.freeAbovePaise !== null
                ? `, free on orders over ${formatPaise(quote.freeAbovePaise)}`
                : ''}
            </p>
            {quote.express && (
              <p className="text-caelens-muted">
                Express: {arrivalBetween(quote.express.minDays, quote.express.maxDays)},{' '}
                {formatPaise(quote.express.extraPaise)} extra
              </p>
            )}
            <p className="text-caelens-muted">
              {quote.codAvailable
                ? quote.codFeePaise > 0
                  ? `Cash on delivery, ${formatPaise(quote.codFeePaise)} extra`
                  : 'Cash on delivery available'
                : 'Cash on delivery is not offered here'}
            </p>
            <p className="text-caelens-muted">Dates are estimates, if you order today.</p>
          </>
        )}
      </div>
    </div>
  );
}

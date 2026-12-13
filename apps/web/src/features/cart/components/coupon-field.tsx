'use client';

import { Check, Ticket, X } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useState } from 'react';

import { Spinner } from '@/components/ui/spinner';
import type { CouponQuote } from '@/features/checkout/types';
import { cn } from '@/lib/utils';

interface Props {
  /** The code in the bag, as typed. Null when there is none. */
  code: string | null;
  /** What the server last said about it. Null while it has not answered. */
  result: CouponQuote | null;
  /** True while a quote is on its way. */
  checking: boolean;
  onApply: (code: string) => void;
  onRemove: () => void;
}

/**
 * Where a shopper types a coupon code.
 *
 * It decides nothing. A code goes into the bag and the next quote says what
 * it is worth, or why it is worth nothing; this only shows that answer. So
 * the bag, the checkout and the order all agree, because they all ask the
 * same server.
 */
export function CouponField({ code, result, checking, onApply, onRemove }: Props) {
  const [draft, setDraft] = useState('');

  // A code is in the bag: show what became of it, not the box.
  if (code) {
    const applied = result?.applied ?? false;
    const shown = result?.code ?? code.toUpperCase();

    return (
      <div className="space-y-1.5">
        <div
          className={cn(
            'flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm',
            applied
              ? 'border-caelens-gold/50 bg-caelens-gold/[0.07]'
              : 'border-caelens-line bg-white/[0.03]',
          )}
        >
          {checking && !result ? (
            <Spinner />
          ) : applied ? (
            <Check className="text-caelens-gold size-4 shrink-0" aria-hidden />
          ) : (
            <Ticket className="text-caelens-muted size-4 shrink-0" aria-hidden />
          )}

          <div className="min-w-0 flex-1">
            <p className="font-mono text-xs tracking-wider text-white">{shown}</p>
            {applied && result?.description && (
              <p className="text-caelens-muted mt-0.5 truncate text-xs">{result.description}</p>
            )}
          </div>

          {applied && result && (
            <span className="text-caelens-gold text-sm">−{formatPaise(result.discountPaise)}</span>
          )}

          <button
            type="button"
            onClick={() => {
              setDraft('');
              onRemove();
            }}
            aria-label={`Remove the code ${shown}`}
            className="text-caelens-muted -mr-1 rounded p-1 transition-colors hover:text-white"
          >
            <X className="size-3.5" />
          </button>
        </div>

        {result && !applied && result.message && (
          <p role="status" className="text-xs text-red-300">
            {result.message}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.trim()) onApply(draft.trim());
      }}
    >
      <label htmlFor="coupon-code" className="sr-only">
        Coupon code
      </label>
      <input
        id="coupon-code"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="Coupon code"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={40}
        className="placeholder:text-caelens-cream/35 focus:border-caelens-gold/60 border-caelens-line min-w-0 flex-1 rounded-xl border bg-transparent px-3.5 py-2.5 font-mono text-sm tracking-wider text-white uppercase outline-none placeholder:font-sans placeholder:tracking-normal placeholder:normal-case"
      />
      <button
        type="submit"
        disabled={!draft.trim()}
        className="hover:border-caelens-gold/60 border-caelens-line rounded-xl border px-4 text-sm text-white transition-colors disabled:opacity-40"
      >
        Apply
      </button>
    </form>
  );
}

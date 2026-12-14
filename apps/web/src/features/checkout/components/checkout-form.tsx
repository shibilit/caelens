'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, Truck, Wallet, Zap } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import {
  looksLikeEmail,
  markFields,
  summarise,
  useFieldErrors,
} from '@/components/ui/field-errors';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { CouponField } from '@/features/cart/components/coupon-field';
import { useCart, type CartLine } from '@/features/cart/store';
import {
  CheckoutError,
  newIdempotencyKey,
  placeOrder,
  quoteCheckout,
} from '@/features/checkout/client';
import { AddressFields, addressProblems, emptyAddress, type AddressDraft } from './address-fields';
import type {
  Address,
  CheckoutQuote,
  DeliveryOption,
  DeliverySpeed,
  PaymentMethod,
  QuoteAdjustment,
} from '@/features/checkout/types';
import { cn } from '@/lib/utils';
import { demoPhoto } from '@/lib/demo-photos';
import { EmptyState } from '@/components/content/empty-state';

/** Turns the local bag into the only thing the server accepts from it. */
function toPayload(lines: CartLine[]) {
  return lines.map((line) => ({
    variantId: line.variantId,
    quantity: line.quantity,
    displayedUnitPricePaise: line.unitPrice,
  }));
}

interface Props {
  /** Null for a guest. Checking out never creates an account. */
  user: { email: string } | null;
  savedAddresses: Address[];
}

/**
 * Checkout.
 *
 * The server prices everything. This form sends variant ids, quantities and
 * where to deliver, then renders whatever comes back — including the bad news
 * that something sold out or changed price while the shopper was deciding.
 * Nothing here computes a total that the customer is charged by.
 */
export function CheckoutForm({ user, savedAddresses }: Props) {
  const router = useRouter();
  const { lines, hydrated, setQuantity, remove, clear, couponCode, setCoupon } = useCart();

  const [addressId, setAddressId] = useState<string>(
    () => savedAddresses.find((entry) => entry.isDefault)?.id ?? savedAddresses[0]?.id ?? '',
  );
  const [draft, setDraft] = useState<AddressDraft>(emptyAddress);
  const [useNewAddress, setUseNewAddress] = useState(savedAddresses.length === 0);
  const [saveAddress, setSaveAddress] = useState(true);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PREPAID');
  const [speed, setSpeed] = useState<DeliverySpeed>('STANDARD');
  const [contactEmail, setContactEmail] = useState(user?.email ?? '');
  const [contactPhone, setContactPhone] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  // A cash order is a promise to be there with the money, so it is asked for.
  const [willPay, setWillPay] = useState(false);
  const marked = useFieldErrors((state) => state.errors);
  const clearMark = useFieldErrors((state) => state.clear);

  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adjustments, setAdjustments] = useState<QuoteAdjustment[]>([]);

  // One key for this visit to the page, reused on every retry: a double-click
  // or a refresh mid-request must not place a second order.
  const [idempotencyKey] = useState(newIdempotencyKey);

  // Counts quote requests so a slow earlier answer cannot overwrite a newer
  // one — typing a PIN code digit by digit fires several, and they do not
  // come back in order.
  const requestId = useRef(0);

  const chosen = savedAddresses.find((entry) => entry.id === addressId) ?? null;
  const postalCode = useNewAddress ? draft.postalCode : (chosen?.postalCode ?? '');
  const payload = useMemo(() => toPayload(lines), [lines]);

  // A zone that does not take cash must not leave cash selected. Derived
  // during render rather than corrected in an effect: the selection the form
  // acts on is this one, everywhere, so there is no moment where the button
  // says one thing and the request sends another.
  const codAvailable = quote?.delivery?.codAvailable ?? true;
  // Until the shop can take money online, cash is the only way to pay.
  const onlineAvailable = quote?.onlinePayments ?? true;
  const effectiveMethod: PaymentMethod = !onlineAvailable
    ? 'COD'
    : paymentMethod === 'COD' && !codAvailable
      ? 'PREPAID'
      : paymentMethod;

  // The same for express: an address that is not offered it gets standard.
  const effectiveSpeed: DeliverySpeed =
    speed === 'EXPRESS' && quote?.delivery && !quote.delivery.express ? 'STANDARD' : speed;

  // Re-quote whenever anything the price depends on changes. The request is a
  // read, so running it often is cheap and keeps the figures honest.
  const refresh = useCallback(async () => {
    const id = ++requestId.current;

    if (payload.length === 0) {
      setQuote(null);
      return;
    }

    setQuoting(true);
    setError(null);

    try {
      const next = await quoteCheckout({
        items: payload,
        postalCode: /^[1-9][0-9]{5}$/.test(postalCode) ? postalCode : undefined,
        paymentMethod: effectiveMethod,
        deliverySpeed: effectiveSpeed,
        couponCode: couponCode ?? undefined,
      });

      if (id !== requestId.current) return;

      setQuote(next);
      setAdjustments(next.adjustments);

      // The server has reduced or dropped lines. Bring the local bag into
      // line, so what the shopper sees here and in the drawer agree.
      for (const adjustment of next.adjustments) {
        const line = next.lines.find((entry) => entry.variantId === adjustment.variantId);
        if (line) setQuantity(adjustment.variantId, line.quantity);
        else if (adjustment.kind !== 'PRICE_CHANGED') remove(adjustment.variantId);
      }
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err.message : 'Could not price your bag.');
    } finally {
      if (id === requestId.current) setQuoting(false);
    }
  }, [payload, postalCode, effectiveMethod, effectiveSpeed, couponCode, setQuantity, remove]);

  useEffect(() => {
    if (!hydrated) return;

    // Left to a microtask so the effect body itself sets no state: a
    // synchronous setState here would cascade a second render before the
    // first has painted.
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void refresh();
    });

    return () => {
      cancelled = true;
    };
  }, [hydrated, refresh]);

  if (!hydrated) {
    return (
      <div className="border-caelens-line h-96 animate-pulse rounded-2xl border bg-white/[0.02]" />
    );
  }

  if (lines.length === 0) {
    return (
      <EmptyState image="knit-1" message="There is nothing to check out. Your bag is empty.">
        <ButtonLink href="/shop">Start shopping</ButtonLink>
      </EmptyState>
    );
  }

  async function onPlace() {
    setError(null);

    // Everything that is missing at once, rather than one complaint per press.
    const problems = {
      contactEmail: !looksLikeEmail(contactEmail.trim()) && 'Please enter your email address.',
      contactPhone:
        !/^(?:\+?91[- ]?)?[6-9][0-9]{9}$/.test(contactPhone.trim()) &&
        'Please enter a 10-digit mobile number.',
      ...(useNewAddress ? addressProblems(draft) : {}),
      willPay:
        effectiveMethod === 'COD' &&
        !willPay &&
        'Please tick the box to say you will be there to pay.',
      terms: !acceptedTerms && 'Please tick the box to accept the terms.',
    };

    if (!markFields(problems)) {
      setError(summarise(problems));
      return;
    }

    if (!useNewAddress && !addressId) {
      setError('Choose a delivery address.');
      return;
    }

    setPlacing(true);

    try {
      const order = await placeOrder({
        items: payload,
        paymentMethod: effectiveMethod,
        deliverySpeed: effectiveSpeed,
        ...(useNewAddress
          ? { address: { ...draft, label: draft.label || undefined } }
          : { addressId }),
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim(),
        customerNote: customerNote.trim() || undefined,
        saveAddress: useNewAddress && Boolean(user) && saveAddress,
        // Only a code the last quote accepted. One it refused stays in the
        // bag, with its reason showing, in case the bag grows to fit it; it
        // is not sent to fail the order. The server checks this one again —
        // including whether this email has used it before.
        couponCode: quote?.coupon?.applied ? quote.coupon.code : undefined,
        idempotencyKey,
      });

      // The bag has become an order; emptying it here means a back button
      // cannot resubmit it (and the idempotency key would stop it anyway).
      clear();

      // A guest carries their tracking token in the link, which is the only
      // thing that will let them open the order again. A signed-in customer
      // just needs the page to know it is a confirmation.
      const query = order.trackingToken
        ? `?token=${encodeURIComponent(order.trackingToken)}`
        : '?placed=1';

      router.push(`/orders/${order.orderNumber}${query}`);
    } catch (err) {
      if (err instanceof CheckoutError) {
        setError(err.message);
        if (err.adjustments?.length) {
          setAdjustments(err.adjustments);
          void refresh();
        }
      } else {
        setError('Could not place your order. Please try again.');
      }
      setPlacing(false);
    }
  }

  const totals = quote?.totals;
  const deliverable = quote?.delivery?.serviceable ?? null;
  const delivery = quote?.delivery?.serviceable ? quote.delivery : null;
  // What choosing to pay online keeps in the customer's pocket.
  const onlineSaving = onlineAvailable && delivery?.codAvailable ? delivery.codFeePaise : 0;

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_380px] lg:gap-16">
      <div className="space-y-10">
        {error && <Alert tone="error">{error}</Alert>}

        {adjustments.length > 0 && (
          <Alert tone="info">
            <p className="font-medium">Your bag has changed:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
              {adjustments.map((adjustment) => (
                <li key={`${adjustment.variantId}-${adjustment.kind}`}>{adjustment.message}</li>
              ))}
            </ul>
          </Alert>
        )}

        {/* --- Contact ------------------------------------------------- */}
        <section className="space-y-5">
          <h2 className="eyebrow border-caelens-line border-b pb-4 text-white">Contact</h2>

          {!user && (
            <p className="text-caelens-muted text-sm">
              Checking out as a guest.{' '}
              <Link
                href="/login?next=/checkout"
                className="text-caelens-ink underline underline-offset-4"
              >
                Sign in
              </Link>{' '}
              to use a saved address and keep your orders together.
            </p>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Email" name="contactEmail" hint="Your confirmation and updates go here.">
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  aria-describedby={describedBy}
                  type="email"
                  autoComplete="email"
                  value={contactEmail}
                  onChange={(event) => setContactEmail(event.target.value)}
                />
              )}
            </Field>

            <Field
              label="Mobile number"
              name="contactPhone"
              hint="For delivery updates from the courier."
            >
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  aria-describedby={describedBy}
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  placeholder="9876543210"
                  value={contactPhone}
                  onChange={(event) => setContactPhone(event.target.value)}
                />
              )}
            </Field>
          </div>
        </section>

        {/* --- Delivery address ---------------------------------------- */}
        <section className="space-y-5">
          <h2 className="eyebrow border-caelens-line border-b pb-4 text-white">Delivery address</h2>

          {savedAddresses.length > 0 && (
            <div className="space-y-3" role="radiogroup" aria-label="Delivery address">
              {savedAddresses.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="radio"
                  aria-checked={!useNewAddress && entry.id === addressId}
                  onClick={() => {
                    setAddressId(entry.id);
                    setUseNewAddress(false);
                  }}
                  className={cn(
                    'w-full rounded-xl border px-4 py-3 text-left text-sm transition-colors',
                    !useNewAddress && entry.id === addressId
                      ? 'border-caelens-cream bg-caelens-surface'
                      : 'border-caelens-line hover:border-caelens-cream/50',
                  )}
                >
                  <span className="block font-medium text-white">
                    {entry.fullName}
                    {entry.label ? (
                      <span className="text-caelens-muted ml-2 text-xs">{entry.label}</span>
                    ) : null}
                  </span>
                  <span className="text-caelens-muted mt-0.5 block text-xs">
                    {[entry.line1, entry.line2, entry.city, entry.state, entry.postalCode]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </button>
              ))}

              <button
                type="button"
                role="radio"
                aria-checked={useNewAddress}
                onClick={() => setUseNewAddress(true)}
                className={cn(
                  'w-full rounded-xl border border-dashed px-4 py-3 text-left text-sm transition-colors',
                  useNewAddress
                    ? 'border-caelens-cream bg-caelens-surface'
                    : 'border-caelens-line hover:border-white/30',
                )}
              >
                Deliver somewhere else
              </button>
            </div>
          )}

          {useNewAddress && (
            <div className="space-y-5">
              <AddressFields value={draft} onChange={setDraft} />

              {user && (
                <label className="text-caelens-muted flex items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="accent-caelens-cream mt-0.5 size-4"
                    checked={saveAddress}
                    onChange={(event) => setSaveAddress(event.target.checked)}
                  />
                  Save this address to my account
                </label>
              )}
            </div>
          )}

          {deliverable === false && (
            <Alert tone="error">We cannot deliver to that PIN code yet. Try another address.</Alert>
          )}
        </section>

        {/* --- Delivery speed ------------------------------------------- */}
        {delivery && (
          <section className="space-y-5">
            <h2 className="eyebrow border-caelens-line border-b pb-4 text-white">Delivery speed</h2>

            <div
              className="grid gap-3 sm:grid-cols-2"
              role="radiogroup"
              aria-label="Delivery speed"
            >
              <PaymentChoice
                icon={Truck}
                title="Standard"
                description={describeOption(delivery.standard)}
                selected={effectiveSpeed === 'STANDARD'}
                onSelect={() => setSpeed('STANDARD')}
              />

              {delivery.express && (
                <PaymentChoice
                  icon={Zap}
                  title="Express"
                  description={describeOption(delivery.express)}
                  selected={effectiveSpeed === 'EXPRESS'}
                  onSelect={() => setSpeed('EXPRESS')}
                />
              )}
            </div>

            <p className="text-caelens-muted text-xs">
              {delivery.express
                ? 'Days are estimates, counted from dispatch.'
                : 'Express delivery is not available for this PIN code yet.'}{' '}
              <Link href="/shipping-policy" className="underline">
                Shipping policy
              </Link>
            </p>
          </section>
        )}

        {/* --- Payment -------------------------------------------------- */}
        <section className="space-y-5">
          <h2 className="eyebrow border-caelens-line border-b pb-4 text-white">Payment</h2>

          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Payment method">
            <PaymentChoice
              icon={Lock}
              title="Pay online"
              description={onlineAvailable ? 'Card, UPI or netbanking.' : 'Coming soon.'}
              disabled={!onlineAvailable}
              badge={onlineSaving > 0 ? `Save ${formatPaise(onlineSaving)}` : undefined}
              selected={effectiveMethod === 'PREPAID'}
              onSelect={() => setPaymentMethod('PREPAID')}
            />

            <PaymentChoice
              icon={Wallet}
              title="Cash on delivery"
              description={describeCash(codAvailable, delivery)}
              selected={effectiveMethod === 'COD'}
              disabled={!codAvailable}
              onSelect={() => setPaymentMethod('COD')}
            />
          </div>

          {effectiveMethod === 'COD' && (
            <div className="border-caelens-line space-y-3 border p-4">
              {onlineSaving > 0 && (
                <p className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span>Pay online and save {formatPaise(onlineSaving)}.</span>
                  <button
                    type="button"
                    className="eyebrow link-rule"
                    onClick={() => setPaymentMethod('PREPAID')}
                  >
                    Pay online instead
                  </button>
                </p>
              )}
              <label
                className={cn(
                  'flex items-start gap-3 text-xs',
                  marked.willPay ? 'font-medium text-red-300' : 'text-caelens-muted',
                )}
              >
                <input
                  type="checkbox"
                  className="accent-caelens-cream mt-0.5 size-4 aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-red-600"
                  aria-invalid={marked.willPay ? true : undefined}
                  checked={willPay}
                  onChange={(event) => {
                    setWillPay(event.target.checked);
                    clearMark('willPay');
                  }}
                />
                <span>
                  I will be there to receive the parcel and pay{' '}
                  {formatPaise(totals?.totalPaise ?? 0)}.
                </span>
              </label>
            </div>
          )}

          {effectiveMethod === 'PREPAID' && (
            <p className="text-caelens-muted text-xs">
              You will be taken to our payment provider to pay once the order is placed. Your card
              and UPI details never reach CAELENS.
            </p>
          )}
        </section>

        {/* --- Note ----------------------------------------------------- */}
        <section className="space-y-5">
          <Field label="Delivery instructions (optional)">
            {({ inputId }) => (
              <Textarea
                id={inputId}
                value={customerNote}
                maxLength={500}
                placeholder="Leave with the security desk, call on arrival…"
                onChange={(event) => setCustomerNote(event.target.value)}
              />
            )}
          </Field>
        </section>
      </div>

      {/* --- Summary --------------------------------------------------- */}
      <aside className="bg-caelens-surface h-fit space-y-5 p-6 lg:sticky lg:top-24 lg:p-8">
        <h2 className="eyebrow text-white">Your order</h2>

        <ul className="divide-caelens-line divide-y">
          {(quote?.lines ?? []).map((line) => (
            <li key={line.variantId} className="flex gap-3 py-3">
              <div className="bg-caelens-bg relative h-16 w-13 shrink-0 overflow-hidden">
                <Image
                  src={line.imageUrl ?? demoPhoto(line.productName)}
                  alt=""
                  fill
                  sizes="56px"
                  className="object-cover"
                />
              </div>

              <div className="min-w-0 flex-1 text-xs">
                <p className="truncate text-white">{line.productName}</p>
                <p className="text-caelens-muted mt-0.5">
                  {line.size} · {line.colorName} · ×{line.quantity}
                </p>
              </div>

              <p className="text-caelens-cream/80 text-xs">{formatPaise(line.lineTotalPaise)}</p>
            </li>
          ))}
        </ul>

        <CouponField
          code={couponCode}
          result={quote?.coupon ?? null}
          checking={quoting}
          onApply={setCoupon}
          onRemove={() => setCoupon(null)}
        />

        <dl className="border-caelens-line space-y-2 border-t pt-4 text-sm">
          <Row label="Subtotal" value={formatPaise(totals?.subtotalPaise ?? 0)} />

          <Row
            label={delivery?.speed === 'EXPRESS' ? 'Express delivery' : 'Delivery'}
            value={
              !quote?.delivery
                ? 'Enter a PIN code'
                : totals?.shippingPaise === 0
                  ? 'Free'
                  : formatPaise(totals?.shippingPaise ?? 0)
            }
          />

          {Boolean(totals?.codFeePaise) && (
            <Row label="Cash on delivery charge" value={formatPaise(totals!.codFeePaise)} />
          )}

          {Boolean(totals?.discountPaise) && (
            <Row
              label={quote?.coupon?.applied ? `Coupon ${quote.coupon.code}` : 'Discount'}
              value={`−${formatPaise(totals!.discountPaise)}`}
            />
          )}
        </dl>

        <div className="border-caelens-line flex items-baseline justify-between border-t pt-4">
          <span className="text-sm text-white">Total</span>
          <span className="text-lg text-white">{formatPaise(totals?.totalPaise ?? 0)}</span>
        </div>

        {quote?.delivery?.serviceable && (
          <p className="text-caelens-muted flex items-center gap-2 text-xs">
            <Truck className="size-3.5" aria-hidden />
            Arrives in {quote.delivery.minDays}–{quote.delivery.maxDays} days
            {quote.delivery.zoneName ? ` · ${quote.delivery.zoneName}` : ''}
          </p>
        )}

        <label
          className={cn(
            'flex items-start gap-3 text-xs',
            marked.terms ? 'font-medium text-red-300' : 'text-caelens-muted',
          )}
        >
          <input
            type="checkbox"
            className="accent-caelens-cream mt-0.5 size-4 aria-[invalid=true]:outline-2 aria-[invalid=true]:outline-red-600"
            aria-invalid={marked.terms ? true : undefined}
            checked={acceptedTerms}
            onChange={(event) => {
              setAcceptedTerms(event.target.checked);
              clearMark('terms');
            }}
          />
          <span>
            I accept the{' '}
            <Link href="/terms-and-conditions" className="underline">
              terms
            </Link>{' '}
            and the{' '}
            <Link href="/return-policy" className="underline">
              return policy
            </Link>
            .
          </span>
        </label>

        <Button
          className="w-full"
          // Left pressable with boxes empty: pressing it is how they are shown.
          disabled={placing || quoting || !quote?.canPlaceOrder}
          onClick={() => void onPlace()}
        >
          {placing && <Spinner />}
          {effectiveMethod === 'COD' ? 'Place order' : 'Place order and pay'}
        </Button>

        <p className="text-caelens-muted text-center text-[11px]">
          Prices are confirmed against our catalogue when you place the order.
        </p>
      </aside>
    </div>
  );
}

/** What the cash on delivery card says, including why it is not on offer. */
function describeCash(available: boolean, delivery: CheckoutQuote['delivery']): string {
  if (!available) {
    return delivery?.codMaxPaise != null
      ? `Available on orders up to ${formatPaise(delivery.codMaxPaise)}.`
      : 'Not available for this address.';
  }

  return delivery?.codFeePaise
    ? `${formatPaise(delivery.codFeePaise)} extra charge.`
    : 'Pay the courier when it arrives.';
}

/** "₹99 · 3–6 days", or "Free · 3–6 days". */
function describeOption(option: DeliveryOption): string {
  const price = option.paise === 0 ? 'Free' : formatPaise(option.paise);
  return `${price} · ${option.minDays}–${option.maxDays} days`;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-caelens-muted">{label}</dt>
      <dd className="text-caelens-cream/85">{value}</dd>
    </div>
  );
}

function PaymentChoice({
  icon: Icon,
  title,
  description,
  badge,
  selected,
  disabled,
  onSelect,
}: {
  icon: typeof Lock;
  title: string;
  description: string;
  /** A short reason to choose this one. */
  badge?: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'rounded-xl border px-4 py-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        selected
          ? 'border-caelens-cream bg-caelens-surface'
          : 'border-caelens-line hover:border-caelens-cream/50',
      )}
    >
      <span className="flex items-center gap-2 text-sm font-medium text-white">
        <Icon className="size-4" aria-hidden />
        {title}
        {badge && (
          <span className="bg-caelens-ink text-caelens-light ml-auto px-2 py-0.5 text-[10px] font-normal tracking-wide uppercase">
            {badge}
          </span>
        )}
      </span>
      <span className="text-caelens-muted mt-1 block text-xs">{description}</span>
    </button>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { Megaphone, Plus, Power, Trash2 } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import type { AdminCoupon, CouponKind, CouponState } from '@/features/admin-coupons/types';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/format';

interface Draft {
  code: string;
  description: string;
  kind: CouponKind;
  percentOff: string;
  amountOffRupees: string;
  maxDiscountRupees: string;
  minSubtotalRupees: string;
  startsAt: string;
  endsAt: string;
  usageLimit: string;
  perCustomerLimit: string;
  isActive: boolean;
  featuredOnHomepage: boolean;
}

const EMPTY: Draft = {
  code: '',
  description: '',
  kind: 'PERCENT',
  percentOff: '10',
  amountOffRupees: '',
  maxDiscountRupees: '',
  minSubtotalRupees: '',
  startsAt: '',
  endsAt: '',
  usageLimit: '',
  perCustomerLimit: '1',
  isActive: true,
  featuredOnHomepage: false,
};

/** An ISO time as a `datetime-local` value, in the browser's own time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function draftFrom(coupon: AdminCoupon): Draft {
  const rupees = (paise: number | null) => (paise === null ? '' : String(paise / 100));

  return {
    code: coupon.code,
    description: coupon.description,
    kind: coupon.kind,
    percentOff: coupon.percentOff === null ? '' : String(coupon.percentOff),
    amountOffRupees: rupees(coupon.amountOffPaise),
    maxDiscountRupees: rupees(coupon.maxDiscountPaise),
    minSubtotalRupees: coupon.minSubtotalPaise ? rupees(coupon.minSubtotalPaise) : '',
    startsAt: toLocalInput(coupon.startsAt),
    endsAt: toLocalInput(coupon.endsAt),
    usageLimit: coupon.usageLimit === null ? '' : String(coupon.usageLimit),
    perCustomerLimit: coupon.perCustomerLimit === null ? '' : String(coupon.perCustomerLimit),
    isActive: coupon.isActive,
    featuredOnHomepage: coupon.featuredOnHomepage,
  };
}

/** Rupees typed into a form, as paise; empty means not set. */
function paiseOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const amount = Number.parseFloat(value);
  return Number.isNaN(amount) ? null : Math.round(amount * 100);
}

function intOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const number = Number.parseInt(value, 10);
  return Number.isNaN(number) ? null : number;
}

/** A `datetime-local` value as an ISO time; empty means open-ended. */
function isoOrNull(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Only the fields that belong to the kind are sent. A percentage coupon with
 * a stray fixed amount would be refused by the database, so the form never
 * sends one rather than asking the person to clear a field they cannot see.
 */
function toPayload(draft: Draft) {
  const percent = draft.kind === 'PERCENT';

  return {
    code: draft.code.trim(),
    description: draft.description.trim(),
    kind: draft.kind,
    percentOff: percent ? intOrNull(draft.percentOff) : null,
    amountOffPaise: percent ? null : paiseOrNull(draft.amountOffRupees),
    maxDiscountPaise: percent ? paiseOrNull(draft.maxDiscountRupees) : null,
    minSubtotalPaise: paiseOrNull(draft.minSubtotalRupees) ?? 0,
    startsAt: isoOrNull(draft.startsAt),
    endsAt: isoOrNull(draft.endsAt),
    usageLimit: intOrNull(draft.usageLimit),
    perCustomerLimit: intOrNull(draft.perCustomerLimit),
    isActive: draft.isActive,
    featuredOnHomepage: draft.featuredOnHomepage,
  };
}

/** What a coupon is worth, in a few words. */
function valueOf(coupon: AdminCoupon): string {
  const off =
    coupon.kind === 'PERCENT'
      ? `${coupon.percentOff}% off${coupon.maxDiscountPaise ? `, up to ${formatPaise(coupon.maxDiscountPaise)}` : ''}`
      : `${formatPaise(coupon.amountOffPaise ?? 0)} off`;

  return coupon.minSubtotalPaise > 0
    ? `${off} on bags of ${formatPaise(coupon.minSubtotalPaise)} or more`
    : off;
}

const STATE: Record<CouponState, { label: string; className: string }> = {
  LIVE: { label: 'Live', className: 'border-emerald-400/40 text-emerald-300' },
  SCHEDULED: { label: 'Scheduled', className: 'border-sky-400/40 text-sky-300' },
  EXPIRED: { label: 'Expired', className: 'border-caelens-line text-caelens-muted' },
  USED_UP: { label: 'Used up', className: 'border-amber-400/40 text-amber-300' },
  OFF: { label: 'Off', className: 'border-caelens-line text-caelens-muted' },
};

function when(iso: string): string {
  return formatDateTime(iso);
}

/**
 * Coupons, for the people who run promotions.
 *
 * Nothing here is trusted by checkout: these are the terms, and the server
 * applies them. A coupon that has been used is never deleted, only switched
 * off, because the orders it discounted still point at it.
 */
export function CouponsManager({ coupons }: { coupons: AdminCoupon[] }) {
  const router = useRouter();

  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run<T>(key: string, action: () => Promise<T>, message: (result: T) => string) {
    setBusy(key);
    setError(null);
    setNotice(null);

    try {
      const result = await action();
      setNotice(message(result));
      setEditing(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }

  const form = (id: string | 'new', used: boolean) => (
    <div className="bg-caelens-surface/40 border-caelens-line space-y-6 rounded-2xl border p-6">
      <h3 className="text-base font-medium text-white">
        {id === 'new' ? 'New coupon' : 'Edit coupon'}
      </h3>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Code"
          name="code"
          hint={
            used
              ? 'Fixed once a customer has used it.'
              : 'Letters, digits, - and _. Customers can type it in any case.'
          }
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              value={draft.code}
              maxLength={32}
              placeholder="WELCOME10"
              disabled={used}
              className="font-mono tracking-wider uppercase"
              onChange={(event) => set('code', event.target.value.toUpperCase())}
            />
          )}
        </Field>

        <Field
          label="Description"
          name="description"
          hint="Shown to the customer once the code applies."
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              value={draft.description}
              maxLength={160}
              placeholder="10% off your first order"
              onChange={(event) => set('description', event.target.value)}
            />
          )}
        </Field>

        <div className="sm:col-span-2">
          <p className="text-caelens-muted mb-2 text-sm">Discount</p>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Discount kind">
            {(
              [
                ['PERCENT', 'A percentage', 'Of the goods, before delivery.'],
                ['FIXED', 'A fixed amount', 'Never more than the goods are worth.'],
              ] as const
            ).map(([kind, title, description]) => (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={draft.kind === kind}
                onClick={() => set('kind', kind)}
                className={cn(
                  'rounded-xl border px-4 py-3 text-left text-sm transition-colors',
                  draft.kind === kind
                    ? 'border-caelens-gold/60 bg-white/[0.06]'
                    : 'border-caelens-line hover:border-white/25',
                )}
              >
                <span className="block font-medium text-white">{title}</span>
                <span className="text-caelens-muted mt-0.5 block text-xs">{description}</span>
              </button>
            ))}
          </div>
        </div>

        {draft.kind === 'PERCENT' ? (
          <>
            <Field label="Percent off" name="percentOff" hint="1 to 90.">
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  aria-describedby={describedBy}
                  type="number"
                  min={1}
                  max={90}
                  value={draft.percentOff}
                  onChange={(event) => set('percentOff', event.target.value)}
                />
              )}
            </Field>

            <Field label="At most (₹)" name="maxDiscountPaise" hint="Leave empty for no cap.">
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  aria-describedby={describedBy}
                  type="number"
                  min={1}
                  value={draft.maxDiscountRupees}
                  onChange={(event) => set('maxDiscountRupees', event.target.value)}
                />
              )}
            </Field>
          </>
        ) : (
          <Field label="Amount off (₹)" name="amountOffPaise">
            {({ inputId }) => (
              <Input
                id={inputId}
                type="number"
                min={1}
                value={draft.amountOffRupees}
                onChange={(event) => set('amountOffRupees', event.target.value)}
              />
            )}
          </Field>
        )}

        <Field
          label="Minimum bag (₹)"
          name="minSubtotalPaise"
          hint="Goods only, before delivery. Empty for none."
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              type="number"
              min={0}
              value={draft.minSubtotalRupees}
              onChange={(event) => set('minSubtotalRupees', event.target.value)}
            />
          )}
        </Field>

        <Field label="Starts" name="startsAt" hint="Empty to start now.">
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              type="datetime-local"
              value={draft.startsAt}
              onChange={(event) => set('startsAt', event.target.value)}
            />
          )}
        </Field>

        <Field label="Ends" name="endsAt" hint="Empty to run until switched off.">
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              type="datetime-local"
              value={draft.endsAt}
              onChange={(event) => set('endsAt', event.target.value)}
            />
          )}
        </Field>

        <Field label="Uses in all" name="usageLimit" hint="Empty for unlimited.">
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              type="number"
              min={1}
              value={draft.usageLimit}
              onChange={(event) => set('usageLimit', event.target.value)}
            />
          )}
        </Field>

        <Field
          label="Uses per customer"
          name="perCustomerLimit"
          hint="Matched by email and account. Empty for unlimited."
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              type="number"
              min={1}
              value={draft.perCustomerLimit}
              onChange={(event) => set('perCustomerLimit', event.target.value)}
            />
          )}
        </Field>

        <label className="text-caelens-muted flex items-start gap-3 text-sm sm:col-span-2">
          <input
            type="checkbox"
            className="accent-caelens-gold mt-0.5 size-4"
            checked={draft.isActive}
            onChange={(event) => set('isActive', event.target.checked)}
          />
          <span>
            Switched on
            <span className="text-caelens-muted block text-xs">
              Off, the code reads as invalid to customers, exactly like one that never existed.
            </span>
          </span>
        </label>

        <label className="text-caelens-muted flex items-start gap-3 text-sm sm:col-span-2">
          <input
            type="checkbox"
            className="accent-caelens-gold mt-0.5 size-4"
            checked={draft.featuredOnHomepage}
            onChange={(event) => set('featuredOnHomepage', event.target.checked)}
          />
          <span>
            Show on the homepage
            <span className="text-caelens-muted block text-xs">
              Advertised in the homepage banner, code and all, while it is live. Only one coupon at
              a time: choosing this one takes the banner from any other.
            </span>
          </span>
        </label>
      </div>

      <div className="border-caelens-line flex gap-3 border-t pt-5">
        <Button
          disabled={busy !== null || !draft.code.trim() || draft.description.trim().length < 3}
          onClick={() =>
            void run(
              id,
              () =>
                id === 'new'
                  ? adminFetch('/admin/coupons', { method: 'POST', json: toPayload(draft) })
                  : adminFetch(`/admin/coupons/${id}`, { method: 'PUT', json: toPayload(draft) }),
              () => 'Coupon saved.',
            )
          }
        >
          {busy === id && <Spinner />}
          Save coupon
        </Button>

        <Button variant="ghost" disabled={busy !== null} onClick={() => setEditing(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {editing === 'new' && form('new', false)}

      {coupons.length === 0 && editing !== 'new' && (
        <p className="text-caelens-muted text-sm">No coupons yet.</p>
      )}

      <ul className="space-y-3">
        {coupons.map((coupon) =>
          editing === coupon.id ? (
            <li key={coupon.id}>{form(coupon.id, coupon.everUsed)}</li>
          ) : (
            <li
              key={coupon.id}
              className={cn(
                'bg-caelens-surface/40 rounded-2xl border p-5',
                coupon.state === 'LIVE' ? 'border-caelens-gold/30' : 'border-caelens-line',
                coupon.state === 'OFF' || coupon.state === 'EXPIRED' ? 'opacity-60' : '',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm tracking-wider text-white">
                      {coupon.code}
                    </span>
                    <span
                      className={cn(
                        'rounded-pill border px-2 py-0.5 text-[10px] tracking-wide uppercase',
                        STATE[coupon.state].className,
                      )}
                    >
                      {STATE[coupon.state].label}
                    </span>
                    {coupon.featuredOnHomepage && (
                      <span className="text-caelens-gold inline-flex items-center gap-1 text-[11px]">
                        <Megaphone className="size-3" aria-hidden />
                        {coupon.state === 'LIVE' ? 'On the homepage' : 'Homepage, once live'}
                      </span>
                    )}
                  </p>

                  <p className="text-caelens-muted mt-1 text-sm">{coupon.description}</p>
                  <p className="text-caelens-muted mt-0.5 text-xs">{valueOf(coupon)}</p>

                  <dl className="text-caelens-muted mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    <Detail label="Used">
                      {coupon.timesUsed}
                      {coupon.usageLimit !== null ? ` of ${coupon.usageLimit}` : ''}
                    </Detail>
                    <Detail label="Given away">{formatPaise(coupon.totalDiscountPaise)}</Detail>
                    <Detail label="Per customer">
                      {coupon.perCustomerLimit === null ? 'unlimited' : coupon.perCustomerLimit}
                    </Detail>
                    {coupon.startsAt && <Detail label="From">{when(coupon.startsAt)}</Detail>}
                    {coupon.endsAt && <Detail label="Until">{when(coupon.endsAt)}</Detail>}
                  </dl>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => {
                      setDraft(draftFrom(coupon));
                      setEditing(coupon.id);
                    }}
                  >
                    Edit
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`${coupon.isActive ? 'Switch off' : 'Switch on'} ${coupon.code}`}
                    title={coupon.isActive ? 'Switch off' : 'Switch on'}
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        `power-${coupon.id}`,
                        () =>
                          adminFetch(`/admin/coupons/${coupon.id}`, {
                            method: 'PUT',
                            json: toPayload({ ...draftFrom(coupon), isActive: !coupon.isActive }),
                          }),
                        () => `${coupon.code} switched ${coupon.isActive ? 'off' : 'on'}.`,
                      )
                    }
                  >
                    {busy === `power-${coupon.id}` ? (
                      <Spinner />
                    ) : (
                      <Power
                        className={cn('size-3.5', coupon.isActive && 'text-caelens-gold')}
                        aria-hidden
                      />
                    )}
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${coupon.code}`}
                    title={coupon.everUsed ? 'Used, so it will be switched off instead' : 'Delete'}
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        `remove-${coupon.id}`,
                        () =>
                          adminFetch<{ deleted: boolean }>(`/admin/coupons/${coupon.id}`, {
                            method: 'DELETE',
                          }),
                        (result) =>
                          result.deleted
                            ? `${coupon.code} deleted.`
                            : `${coupon.code} has been used, so it was switched off rather than deleted.`,
                      )
                    }
                  >
                    {busy === `remove-${coupon.id}` ? (
                      <Spinner />
                    ) : (
                      <Trash2 className="size-3.5" aria-hidden />
                    )}
                  </Button>
                </div>
              </div>
            </li>
          ),
        )}
      </ul>

      {editing === null && (
        <Button
          variant="outline"
          onClick={() => {
            setDraft(EMPTY);
            setEditing('new');
          }}
        >
          <Plus className="size-4" aria-hidden />
          New coupon
        </Button>
      )}
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex gap-1.5">
      <dt className="text-caelens-cream/30">{label}</dt>
      <dd>{children}</dd>
    </span>
  );
}

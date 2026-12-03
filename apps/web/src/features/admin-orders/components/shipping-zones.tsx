'use client';

import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { formatPaise } from '@caelens/shared';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import type { ShippingZone } from '@/features/admin-orders/types';
import { cn } from '@/lib/utils';

interface Draft {
  name: string;
  pincodePrefixes: string;
  feeRupees: string;
  freeAboveRupees: string;
  codAvailable: boolean;
  codFeeRupees: string;
  minDays: string;
  maxDays: string;
  isDefault: boolean;
}

const EMPTY: Draft = {
  name: '',
  pincodePrefixes: '',
  feeRupees: '99',
  freeAboveRupees: '',
  codAvailable: true,
  codFeeRupees: '59',
  minDays: '3',
  maxDays: '7',
  isDefault: false,
};

function draftFrom(zone: ShippingZone): Draft {
  return {
    name: zone.name,
    pincodePrefixes: zone.pincodePrefixes.join(', '),
    feeRupees: String(zone.feePaise / 100),
    freeAboveRupees: zone.freeAbovePaise === null ? '' : String(zone.freeAbovePaise / 100),
    codAvailable: zone.codAvailable,
    codFeeRupees: String(zone.codFeePaise / 100),
    minDays: String(zone.minDays),
    maxDays: String(zone.maxDays),
    isDefault: zone.isDefault,
  };
}

/** Rupees typed into a form, as the paise the API stores. */
function toPaise(value: string): number {
  const amount = Number.parseFloat(value);
  return Number.isNaN(amount) ? 0 : Math.round(amount * 100);
}

function toPayload(draft: Draft) {
  return {
    name: draft.name.trim(),
    pincodePrefixes: draft.pincodePrefixes
      .split(/[,\s]+/)
      .map((prefix) => prefix.trim())
      .filter((prefix) => prefix.length > 0),
    feePaise: toPaise(draft.feeRupees),
    // An empty field means no threshold at all, which is different from a
    // threshold of zero (everything ships free).
    freeAbovePaise: draft.freeAboveRupees.trim() === '' ? null : toPaise(draft.freeAboveRupees),
    codAvailable: draft.codAvailable,
    codFeePaise: toPaise(draft.codFeeRupees),
    minDays: Number.parseInt(draft.minDays, 10) || 0,
    maxDays: Number.parseInt(draft.maxDays, 10) || 0,
    isDefault: draft.isDefault,
  };
}

/**
 * Delivery zones.
 *
 * Rates are rows rather than code because the supplier books the courier and
 * the real figures are whatever was negotiated. A PIN code matches the zone
 * with the longest matching prefix, so a city zone always beats a state one;
 * the zone marked default catches everything else and cannot be removed.
 */
export function ShippingZones({ zones }: { zones: ShippingZone[] }) {
  const router = useRouter();

  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key);
    setError(null);
    setNotice(null);

    try {
      await action();
      setNotice(message);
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

  const form = (id: string | 'new') => (
    <div className="bg-caelens-surface/40 space-y-6 rounded-2xl border border-white/10 p-6">
      <h3 className="text-base font-medium text-white">
        {id === 'new' ? 'New zone' : 'Edit zone'}
      </h3>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Name">
            {({ inputId }) => (
              <Input
                id={inputId}
                value={draft.name}
                maxLength={120}
                placeholder="Bangalore and Karnataka"
                onChange={(event) => set('name', event.target.value)}
              />
            )}
          </Field>
        </div>

        <div className="sm:col-span-2">
          <Field
            label="PIN code prefixes"
            hint="Leading digits, separated by commas — 56, 57. Leave empty on the default zone."
          >
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={draft.pincodePrefixes}
                placeholder="56, 57, 58"
                disabled={draft.isDefault}
                onChange={(event) => set('pincodePrefixes', event.target.value)}
              />
            )}
          </Field>
        </div>

        <Field label="Delivery charge (₹)">
          {({ inputId }) => (
            <Input
              id={inputId}
              type="number"
              min={0}
              step="1"
              value={draft.feeRupees}
              onChange={(event) => set('feeRupees', event.target.value)}
            />
          )}
        </Field>

        <Field label="Free above (₹)" hint="Leave empty to always charge.">
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              type="number"
              min={0}
              step="1"
              value={draft.freeAboveRupees}
              onChange={(event) => set('freeAboveRupees', event.target.value)}
            />
          )}
        </Field>

        <Field label="Earliest delivery (days)">
          {({ inputId }) => (
            <Input
              id={inputId}
              type="number"
              min={0}
              max={90}
              value={draft.minDays}
              onChange={(event) => set('minDays', event.target.value)}
            />
          )}
        </Field>

        <Field label="Latest delivery (days)">
          {({ inputId }) => (
            <Input
              id={inputId}
              type="number"
              min={0}
              max={90}
              value={draft.maxDays}
              onChange={(event) => set('maxDays', event.target.value)}
            />
          )}
        </Field>

        <label className="text-caelens-cream/70 flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="accent-caelens-gold mt-0.5 size-4"
            checked={draft.codAvailable}
            onChange={(event) => set('codAvailable', event.target.checked)}
          />
          <span>
            Offer cash on delivery
            <span className="text-caelens-cream/40 block text-xs">
              Off hides the option at checkout for these PIN codes.
            </span>
          </span>
        </label>

        <Field label="Cash handling charge (₹)">
          {({ inputId }) => (
            <Input
              id={inputId}
              type="number"
              min={0}
              step="1"
              disabled={!draft.codAvailable}
              value={draft.codFeeRupees}
              onChange={(event) => set('codFeeRupees', event.target.value)}
            />
          )}
        </Field>

        <label className="text-caelens-cream/70 flex items-start gap-3 text-sm sm:col-span-2">
          <input
            type="checkbox"
            className="accent-caelens-gold mt-0.5 size-4"
            checked={draft.isDefault}
            onChange={(event) => set('isDefault', event.target.checked)}
          />
          <span>
            Use for every other PIN code
            <span className="text-caelens-cream/40 block text-xs">
              Exactly one zone does this. Ticking it moves the role here from whichever zone has it
              now.
            </span>
          </span>
        </label>
      </div>

      <div className="flex gap-3 border-t border-white/8 pt-5">
        <Button
          disabled={busy !== null || !draft.name.trim()}
          onClick={() =>
            void run(
              id,
              () =>
                id === 'new'
                  ? adminFetch('/admin/shipping/zones', { method: 'POST', json: toPayload(draft) })
                  : adminFetch(`/admin/shipping/zones/${id}`, {
                      method: 'PATCH',
                      json: toPayload(draft),
                    }),
              'Zone saved.',
            )
          }
        >
          {busy === id && <Spinner />}
          Save zone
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

      {editing === 'new' && form('new')}

      <ul className="space-y-3">
        {zones.map((zone) =>
          editing === zone.id ? (
            <li key={zone.id}>{form(zone.id)}</li>
          ) : (
            <li
              key={zone.id}
              className={cn(
                'bg-caelens-surface/40 rounded-2xl border p-5',
                zone.isDefault ? 'border-caelens-gold/35' : 'border-white/10',
                zone.isActive ? '' : 'opacity-55',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm text-white">
                    {zone.name}
                    {zone.isDefault && (
                      <span className="rounded-pill border-caelens-gold/40 text-caelens-gold border px-2 py-0.5 text-[10px] tracking-wide uppercase">
                        Everywhere else
                      </span>
                    )}
                    {!zone.isActive && (
                      <span className="text-caelens-cream/45 rounded-pill border border-white/15 px-2 py-0.5 text-[10px] tracking-wide uppercase">
                        Retired
                      </span>
                    )}
                  </p>

                  <p className="text-caelens-cream/50 mt-1 text-xs">
                    {zone.pincodePrefixes.length > 0
                      ? `PIN codes starting ${zone.pincodePrefixes.join(', ')}`
                      : 'Any PIN code no other zone claims'}
                  </p>

                  <dl className="text-caelens-cream/45 mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    <Detail label="Delivery">{formatPaise(zone.feePaise)}</Detail>
                    <Detail label="Free above">
                      {zone.freeAbovePaise === null ? 'never' : formatPaise(zone.freeAbovePaise)}
                    </Detail>
                    <Detail label="COD">
                      {zone.codAvailable ? `${formatPaise(zone.codFeePaise)} handling` : 'off'}
                    </Detail>
                    <Detail label="Arrives">
                      {zone.minDays}–{zone.maxDays} days
                    </Detail>
                  </dl>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDraft(draftFrom(zone));
                      setEditing(zone.id);
                    }}
                  >
                    Edit
                  </Button>

                  {!zone.isDefault && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove the ${zone.name} zone`}
                      disabled={busy !== null}
                      onClick={() =>
                        void run(
                          zone.id,
                          () =>
                            adminFetch(`/admin/shipping/zones/${zone.id}`, { method: 'DELETE' }),
                          'Zone removed.',
                        )
                      }
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </Button>
                  )}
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
          New zone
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

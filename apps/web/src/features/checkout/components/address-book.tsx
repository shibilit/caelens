'use client';

import { useRouter } from 'next/navigation';
import { Plus, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  CheckoutError,
  makeAddressDefault,
  removeAddress,
  saveAddress,
  updateAddress,
} from '@/features/checkout/client';
import { markFields, summarise } from '@/components/ui/field-errors';
import type { Address } from '@/features/checkout/types';
import { addressProblems, AddressFields, emptyAddress, type AddressDraft } from './address-fields';
import { cn } from '@/lib/utils';

function draftFrom(address: Address): AddressDraft {
  return {
    label: address.label ?? '',
    fullName: address.fullName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2 ?? '',
    landmark: address.landmark ?? '',
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
  };
}

/**
 * The customer's saved addresses.
 *
 * Deleting hides rather than erases: an order points at the address it was
 * placed from, and tidying the book must not change what a past order says.
 * The customer is not told that — to them it is simply gone.
 */
export function AddressBook({ addresses }: { addresses: Address[] }) {
  const router = useRouter();

  const [editing, setEditing] = useState<string | 'new' | null>(
    addresses.length === 0 ? 'new' : null,
  );
  const [draft, setDraft] = useState<AddressDraft>(emptyAddress);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    setError(null);

    try {
      await action();
      setEditing(null);
      setDraft(emptyAddress);
      router.refresh();
    } catch (err) {
      setError(err instanceof CheckoutError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  function startEdit(address: Address) {
    setDraft(draftFrom(address));
    setEditing(address.id);
    setError(null);
  }

  const form = (id: string | 'new') => (
    <div className="border-caelens-line space-y-6 rounded-2xl border bg-white/[0.03] p-6">
      <h2 className="text-base font-medium text-white">
        {id === 'new' ? 'New address' : 'Edit address'}
      </h2>

      <AddressFields value={draft} onChange={setDraft} showLabel />

      <div className="border-caelens-line flex gap-3 border-t pt-5">
        <Button
          disabled={busy !== null}
          onClick={() => {
            const problems = addressProblems(draft);
            if (!markFields(problems)) {
              setError(summarise(problems));
              return;
            }

            void run(id, () => {
              const input = { ...draft, label: draft.label || undefined };
              return id === 'new' ? saveAddress(input) : updateAddress(id, input);
            });
          }}
        >
          {busy === id && <Spinner />}
          Save address
        </Button>

        <Button
          variant="ghost"
          disabled={busy !== null}
          onClick={() => {
            setEditing(null);
            setDraft(emptyAddress);
          }}
        >
          Cancel
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {error && <Alert tone="error">{error}</Alert>}

      {editing === 'new' && form('new')}

      <ul className="space-y-4">
        {addresses.map((address) =>
          editing === address.id ? (
            <li key={address.id}>{form(address.id)}</li>
          ) : (
            <li
              key={address.id}
              className={cn(
                'rounded-2xl border p-5',
                address.isDefault ? 'border-caelens-gold/35' : 'border-caelens-line',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm text-white">
                    {address.fullName}
                    {address.label && (
                      <span className="text-caelens-muted text-xs">{address.label}</span>
                    )}
                    {address.isDefault && (
                      <span className="rounded-pill border-caelens-gold/40 text-caelens-gold border px-2 py-0.5 text-[10px] tracking-wide uppercase">
                        Default
                      </span>
                    )}
                  </p>

                  <address className="text-caelens-muted mt-2 text-sm not-italic">
                    {[address.line1, address.line2, address.landmark].filter(Boolean).join(', ')}
                    <br />
                    {address.city}, {address.state} {address.postalCode}
                    <br />
                    <span className="text-caelens-muted">{address.phone}</span>
                  </address>
                </div>

                <div className="flex items-center gap-2">
                  {!address.isDefault && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => void run(address.id, () => makeAddressDefault(address.id))}
                    >
                      <Star className="size-3.5" aria-hidden />
                      Make default
                    </Button>
                  )}

                  <Button size="sm" variant="outline" onClick={() => startEdit(address)}>
                    Edit
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove the address for ${address.fullName}`}
                    disabled={busy !== null}
                    onClick={() => void run(address.id, () => removeAddress(address.id))}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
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
            setDraft(emptyAddress);
            setEditing('new');
          }}
        >
          <Plus className="size-4" aria-hidden />
          Add an address
        </Button>
      )}
    </div>
  );
}

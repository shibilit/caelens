'use client';

import { Field, Input } from '@/components/ui/field';

export interface AddressDraft {
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
}

export const emptyAddress: AddressDraft = {
  label: '',
  fullName: '',
  phone: '',
  line1: '',
  line2: '',
  landmark: '',
  city: '',
  state: '',
  postalCode: '',
};

/**
 * The fields of an Indian delivery address.
 *
 * One component, used at checkout and in the account's address book, so the
 * two can never drift into asking for different things. Validation is the
 * API's — these are just the inputs — but `inputMode` and `autoComplete` are
 * set so a phone keyboard offers digits and the browser can fill it in.
 */
export function AddressFields({
  value,
  onChange,
  showLabel = false,
}: {
  value: AddressDraft;
  onChange: (next: AddressDraft) => void;
  /** Show the "Home"/"Office" nickname. Useful in the address book only. */
  showLabel?: boolean;
}) {
  function set<K extends keyof AddressDraft>(key: K, next: AddressDraft[K]) {
    onChange({ ...value, [key]: next });
  }

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {showLabel && (
        <div className="sm:col-span-2">
          <Field label="Nickname (optional)" hint="Home, Office — only you see this.">
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={value.label}
                maxLength={60}
                onChange={(event) => set('label', event.target.value)}
              />
            )}
          </Field>
        </div>
      )}

      <Field label="Full name">
        {({ inputId }) => (
          <Input
            id={inputId}
            autoComplete="name"
            value={value.fullName}
            maxLength={160}
            onChange={(event) => set('fullName', event.target.value)}
          />
        )}
      </Field>

      <Field label="Mobile number">
        {({ inputId }) => (
          <Input
            id={inputId}
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="9876543210"
            value={value.phone}
            onChange={(event) => set('phone', event.target.value)}
          />
        )}
      </Field>

      <div className="sm:col-span-2">
        <Field label="Address">
          {({ inputId }) => (
            <Input
              id={inputId}
              autoComplete="address-line1"
              placeholder="Flat, house number, street"
              value={value.line1}
              maxLength={200}
              onChange={(event) => set('line1', event.target.value)}
            />
          )}
        </Field>
      </div>

      <div className="sm:col-span-2">
        <Field label="Area (optional)">
          {({ inputId }) => (
            <Input
              id={inputId}
              autoComplete="address-line2"
              value={value.line2}
              maxLength={200}
              onChange={(event) => set('line2', event.target.value)}
            />
          )}
        </Field>
      </div>

      <div className="sm:col-span-2">
        <Field label="Landmark (optional)" hint="Helps the courier find you.">
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              value={value.landmark}
              maxLength={160}
              onChange={(event) => set('landmark', event.target.value)}
            />
          )}
        </Field>
      </div>

      <Field label="PIN code">
        {({ inputId }) => (
          <Input
            id={inputId}
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="560025"
            value={value.postalCode}
            maxLength={6}
            // Digits only as they type: a PIN code with a stray space is a
            // delivery estimate that silently never appears.
            onChange={(event) => set('postalCode', event.target.value.replace(/[^0-9]/g, ''))}
          />
        )}
      </Field>

      <Field label="City">
        {({ inputId }) => (
          <Input
            id={inputId}
            autoComplete="address-level2"
            value={value.city}
            maxLength={120}
            onChange={(event) => set('city', event.target.value)}
          />
        )}
      </Field>

      <div className="sm:col-span-2">
        <Field label="State">
          {({ inputId }) => (
            <Input
              id={inputId}
              autoComplete="address-level1"
              value={value.state}
              maxLength={120}
              onChange={(event) => set('state', event.target.value)}
            />
          )}
        </Field>
      </div>
    </div>
  );
}

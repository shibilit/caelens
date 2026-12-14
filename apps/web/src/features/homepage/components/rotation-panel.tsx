'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import { revalidateHomepage } from '@/features/homepage/actions';
import type {
  RotationInterval,
  RotationSettings,
  SelectionStrategy,
} from '@/features/homepage/campaign-admin-types';

const INTERVALS: Array<{ value: RotationInterval; label: string }> = [
  { value: 'HOUR', label: 'Hour' },
  { value: 'DAY', label: 'Day' },
  { value: 'WEEK', label: 'Week' },
];

const STRATEGIES: Array<{ value: SelectionStrategy; label: string; hint: string }> = [
  {
    value: 'ROUND_ROBIN',
    label: 'Round robin',
    hint: 'Whichever campaign was shown longest ago goes next. Even and predictable.',
  },
  {
    value: 'RANDOM',
    label: 'Random',
    hint: 'A fresh draw each period, skipping what was shown recently.',
  },
  {
    value: 'WEIGHTED',
    label: 'Weighted',
    hint: "A draw where each campaign's rotation weight is how many tickets it holds.",
  },
];

/**
 * How the homepage picks itself.
 *
 * The two numbers here are the ones that surprise people, so they are
 * explained in place: the interval is how long a choice sticks — a reload
 * inside the same period always shows the same campaign — and the memory is
 * how many past periods a campaign has to sit out before it can come round
 * again.
 */
export function RotationPanel({ settings }: { settings: RotationSettings | null }) {
  const router = useRouter();

  const [enabled, setEnabled] = useState(settings?.enabled ?? true);
  const [interval, setInterval] = useState<RotationInterval>(settings?.interval ?? 'DAY');
  const [intervalCount, setIntervalCount] = useState(String(settings?.intervalCount ?? 1));
  const [avoidRecentCount, setAvoidRecentCount] = useState(String(settings?.avoidRecentCount ?? 7));
  const [strategy, setStrategy] = useState<SelectionStrategy>(settings?.strategy ?? 'ROUND_ROBIN');
  const [timezone, setTimezone] = useState(settings?.timezone ?? 'Asia/Kolkata');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const chosen = STRATEGIES.find((item) => item.value === strategy);

  async function onSave() {
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      await adminFetch('/admin/homepage/rotation', {
        method: 'PATCH',
        json: {
          enabled,
          interval,
          intervalCount: Number(intervalCount) || 1,
          avoidRecentCount: Number(avoidRecentCount) || 0,
          strategy,
          timezone: timezone.trim() || 'Asia/Kolkata',
        },
      });

      await revalidateHomepage();
      setNotice('Saved. The next period will use these settings.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-6">
      <header>
        <h2 className="text-xl font-semibold text-white">Rotation</h2>
        <p className="text-caelens-muted mt-1 max-w-2xl text-sm">
          What the homepage does when nothing is pinned and no window is open. A choice holds for
          the whole period, so reloading the storefront never reshuffles it.
        </p>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="bg-caelens-surface/40 border-caelens-line space-y-6 rounded-2xl border p-6">
        <label className="text-caelens-muted flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="accent-caelens-gold mt-0.5 size-4"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          <span>
            Rotate the homepage automatically
            <span className="text-caelens-muted block text-xs">
              Off means only pins and scheduled windows change the hero. With neither, the
              storefront falls back to the live hero images.
            </span>
          </span>
        </label>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Change every"
            name="intervalCount"
            hint="How long one campaign holds the homepage."
          >
            {({ inputId, describedBy }) => (
              <div className="flex gap-3">
                <Input
                  id={inputId}
                  aria-describedby={describedBy}
                  type="number"
                  min={1}
                  max={52}
                  value={intervalCount}
                  onChange={(event) => setIntervalCount(event.target.value)}
                  className="w-24"
                />
                <Select
                  value={interval}
                  aria-label="Period"
                  onChange={(event) => setInterval(event.target.value as RotationInterval)}
                >
                  {INTERVALS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                      {Number(intervalCount) > 1 ? 's' : ''}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </Field>

          <Field
            label="Don't repeat within"
            name="avoidRecentCount"
            hint="Past periods a campaign sits out. 0 allows the same one twice in a row."
          >
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                type="number"
                min={0}
                max={365}
                value={avoidRecentCount}
                onChange={(event) => setAvoidRecentCount(event.target.value)}
              />
            )}
          </Field>

          <Field label="How to choose" name="strategy" hint={chosen?.hint}>
            {({ inputId, describedBy }) => (
              <Select
                id={inputId}
                aria-describedby={describedBy}
                value={strategy}
                onChange={(event) => setStrategy(event.target.value as SelectionStrategy)}
              >
                {STRATEGIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <Field
            label="Time zone"
            name="timezone"
            hint="Where a day begins, for both rotation and scheduled windows."
          >
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={timezone}
                maxLength={64}
                onChange={(event) => setTimezone(event.target.value)}
              />
            )}
          </Field>
        </div>

        <div className="border-caelens-line border-t pt-5">
          <Button onClick={onSave} disabled={saving}>
            {saving && <Spinner />}
            Save rotation settings
          </Button>
        </div>
      </div>
    </section>
  );
}

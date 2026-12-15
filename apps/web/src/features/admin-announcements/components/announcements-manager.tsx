'use client';

import { useRouter } from 'next/navigation';
import { Plus, Power, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { markFields, summarise } from '@/components/ui/field-errors';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import type { AdminAnnouncement, AnnouncementState } from '@/features/admin-announcements/types';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/** The same limit the server holds to. About 45 letters fit on a phone. */
const MAX_MESSAGE = 60;
const SAFE_LINK = /^(\/([^/\s][^\s]*)?|https:\/\/[^\s]+)$/;

interface Draft {
  message: string;
  linkUrl: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

const EMPTY: Draft = { message: '', linkUrl: '', startsAt: '', endsAt: '', isActive: true };

/** An ISO time as a `datetime-local` value, in the browser's own time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function isoOrNull(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function draftFrom(item: AdminAnnouncement): Draft {
  return {
    message: item.message,
    linkUrl: item.linkUrl ?? '',
    startsAt: toLocalInput(item.startsAt),
    endsAt: toLocalInput(item.endsAt),
    isActive: item.isActive,
  };
}

function toPayload(draft: Draft) {
  return {
    message: draft.message.trim(),
    linkUrl: draft.linkUrl.trim() || null,
    startsAt: isoOrNull(draft.startsAt),
    endsAt: isoOrNull(draft.endsAt),
    isActive: draft.isActive,
  };
}

const STATE: Record<AnnouncementState, { label: string; className: string }> = {
  SHOWING: { label: 'Showing now', className: 'border-emerald-400/40 text-emerald-300' },
  COVERED: { label: 'Behind a newer one', className: 'border-amber-400/40 text-amber-300' },
  SCHEDULED: { label: 'Scheduled', className: 'border-sky-400/40 text-sky-300' },
  ENDED: { label: 'Ended', className: 'border-caelens-line text-caelens-muted' },
  OFF: { label: 'Off', className: 'border-caelens-line text-caelens-muted' },
};

/** The strip as the shop draws it, at the width of a phone. */
function Preview({ message }: { message: string }) {
  return (
    <div className="max-w-[375px]">
      <p className="bg-caelens-ink text-caelens-light eyebrow flex h-8 items-center justify-center truncate px-4 !text-[10px]">
        <span className="truncate">{message.trim() || 'Your message appears here'}</span>
      </p>
    </div>
  );
}

/**
 * The line in the black strip above the shop's menu.
 *
 * Nothing needs a deploy: a change is on the shop within a minute.
 */
export function AnnouncementsManager({ announcements }: { announcements: AdminAnnouncement[] }) {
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

  function save(id: string | 'new') {
    const starts = isoOrNull(draft.startsAt);
    const ends = isoOrNull(draft.endsAt);

    const problems = {
      message: draft.message.trim().length < 3 && 'Please enter the message.',
      linkUrl:
        draft.linkUrl.trim() !== '' &&
        !SAFE_LINK.test(draft.linkUrl.trim()) &&
        'Enter a link starting with / or https://',
      endsAt:
        starts !== null && ends !== null && ends <= starts && 'It has to end after it starts.',
    };

    if (!markFields(problems)) {
      setError(summarise(problems));
      return;
    }

    void run(
      id,
      () =>
        id === 'new'
          ? adminFetch('/admin/announcements', { method: 'POST', json: toPayload(draft) })
          : adminFetch(`/admin/announcements/${id}`, { method: 'PUT', json: toPayload(draft) }),
      'Announcement saved.',
    );
  }

  const form = (id: string | 'new') => (
    <div className="bg-caelens-surface/40 border-caelens-line space-y-6 rounded-2xl border p-6">
      <h3 className="text-base font-medium text-white">
        {id === 'new' ? 'New announcement' : 'Edit announcement'}
      </h3>

      <Preview message={draft.message} />

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field
            label="Message"
            name="message"
            hint={`${draft.message.trim().length} of ${MAX_MESSAGE}. About 45 letters fit on a phone before it is cut short.`}
          >
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={draft.message}
                maxLength={MAX_MESSAGE}
                placeholder="Free delivery this weekend"
                onChange={(event) => set('message', event.target.value)}
              />
            )}
          </Field>
        </div>

        <div className="sm:col-span-2">
          <Field
            label="Link (optional)"
            name="linkUrl"
            hint="Where a tap goes: a page on your shop like /shop?sort=newest, or an address starting with https://. Empty for plain text."
          >
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={draft.linkUrl}
                maxLength={300}
                placeholder="/shop"
                onChange={(event) => set('linkUrl', event.target.value)}
              />
            )}
          </Field>
        </div>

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

        <Field label="Ends" name="endsAt" hint="Empty to stay until you switch it off.">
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
              Off, it never shows, whatever its dates say.
            </span>
          </span>
        </label>
      </div>

      <div className="border-caelens-line flex gap-3 border-t pt-5">
        <Button disabled={busy !== null} onClick={() => save(id)}>
          {busy === id && <Spinner />}
          Save announcement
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

      {announcements.length === 0 && editing !== 'new' && (
        <p className="text-caelens-muted text-sm">
          Nothing set up. The shop shows its usual line about returns.
        </p>
      )}

      <ul className="space-y-3">
        {announcements.map((item) =>
          editing === item.id ? (
            <li key={item.id}>{form(item.id)}</li>
          ) : (
            <li
              key={item.id}
              className={cn(
                'bg-caelens-surface/40 rounded-2xl border p-5',
                item.state === 'SHOWING' ? 'border-caelens-gold/30' : 'border-caelens-line',
                item.state === 'OFF' || item.state === 'ENDED' ? 'opacity-60' : '',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 space-y-2">
                  <Preview message={item.message} />

                  <p className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'rounded-pill border px-2 py-0.5 text-[10px] tracking-wide uppercase',
                        STATE[item.state].className,
                      )}
                    >
                      {STATE[item.state].label}
                    </span>
                    {item.linkUrl && (
                      <span className="text-caelens-muted font-mono text-xs">→ {item.linkUrl}</span>
                    )}
                  </p>

                  <dl className="text-caelens-muted flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    {item.startsAt && (
                      <span className="flex gap-1.5">
                        <dt className="text-caelens-cream/30">From</dt>
                        <dd>{formatDateTime(item.startsAt)}</dd>
                      </span>
                    )}
                    {item.endsAt && (
                      <span className="flex gap-1.5">
                        <dt className="text-caelens-cream/30">Until</dt>
                        <dd>{formatDateTime(item.endsAt)}</dd>
                      </span>
                    )}
                  </dl>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => {
                      setDraft(draftFrom(item));
                      setEditing(item.id);
                    }}
                  >
                    Edit
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={item.isActive ? 'Switch off' : 'Switch on'}
                    title={item.isActive ? 'Switch off' : 'Switch on'}
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        `power-${item.id}`,
                        () =>
                          adminFetch(`/admin/announcements/${item.id}`, {
                            method: 'PUT',
                            json: toPayload({ ...draftFrom(item), isActive: !item.isActive }),
                          }),
                        item.isActive ? 'Switched off.' : 'Switched on.',
                      )
                    }
                  >
                    {busy === `power-${item.id}` ? (
                      <Spinner />
                    ) : (
                      <Power
                        className={cn('size-3.5', item.isActive && 'text-caelens-gold')}
                        aria-hidden
                      />
                    )}
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Delete"
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        `remove-${item.id}`,
                        () => adminFetch(`/admin/announcements/${item.id}`, { method: 'DELETE' }),
                        'Deleted.',
                      )
                    }
                  >
                    {busy === `remove-${item.id}` ? (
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
          New announcement
        </Button>
      )}
    </div>
  );
}

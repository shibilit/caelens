'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Campaign, CampaignList, CampaignStatus } from '../types';

const BASE = '/admin/newsletter/campaigns';

/** How often the counts are read again while mail is going out. */
const REFRESH_MS = 3000;

const STATUS: Record<CampaignStatus, { label: string; tone: string }> = {
  DRAFT: { label: 'Draft', tone: 'border-caelens-line text-caelens-muted' },
  SENDING: { label: 'Sending', tone: 'border-amber-400/30 bg-amber-400/10 text-amber-200' },
  SENT: { label: 'Sent', tone: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' },
};

const people = (count: number) => `${count} ${count === 1 ? 'subscriber' : 'subscribers'}`;

/**
 * Writing newsletters and sending them. A draft can be changed and tested as
 * often as needed; sending is confirmed first and cannot be taken back.
 */
export function CampaignsManager({
  campaigns,
  canSend,
}: {
  campaigns: CampaignList;
  canSend: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Campaign | 'new' | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sending = campaigns.items.some((campaign) => campaign.status === 'SENDING');

  useEffect(() => {
    if (!sending) return;
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [sending, router]);

  async function run(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(message);
      setEditing(null);
      setConfirming(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const json = {
      subject: String(data.get('subject') ?? ''),
      body: String(data.get('body') ?? ''),
    };
    const existing = editing !== 'new' ? editing : null;

    void run(
      'save',
      () =>
        adminFetch(existing ? `${BASE}/${existing.id}` : BASE, {
          method: existing ? 'PATCH' : 'POST',
          json,
        }),
      'Draft saved.',
    );
  }

  const draft = editing !== 'new' ? editing : null;

  return (
    <div className="space-y-6">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {editing ? (
        <form
          key={draft?.id ?? 'new'}
          onSubmit={save}
          className="bg-caelens-surface/40 border-caelens-line space-y-5 rounded-2xl border p-6"
          noValidate
        >
          <h2 className="text-base font-medium text-white">
            {draft ? 'Edit draft' : 'New campaign'}
          </h2>

          <Field label="Subject" name="subject">
            {({ inputId }) => (
              <Input id={inputId} name="subject" maxLength={150} defaultValue={draft?.subject} />
            )}
          </Field>

          <Field
            label="Message"
            name="body"
            hint="Plain text. Leave a blank line between paragraphs; web addresses become links. The unsubscribe link is added for you."
          >
            {({ inputId, describedBy }) => (
              <Textarea
                id={inputId}
                name="body"
                rows={12}
                maxLength={20000}
                defaultValue={draft?.body}
                aria-describedby={describedBy}
              />
            )}
          </Field>

          <div className="flex gap-3">
            <Button type="submit" disabled={busy !== null}>
              {busy === 'save' && <Spinner className="size-3.5" label="Saving" />}
              Save draft
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button onClick={() => setEditing('new')}>New campaign</Button>
      )}

      {campaigns.items.length === 0 ? (
        <p className="text-caelens-muted border-caelens-line rounded-2xl border border-dashed p-12 text-center text-sm">
          No campaigns yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {campaigns.items.map((campaign) => (
            <li
              key={campaign.id}
              className="bg-caelens-surface/40 border-caelens-line space-y-4 rounded-2xl border p-5"
            >
              <div>
                <p className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-white">{campaign.subject}</span>
                  <span
                    className={cn(
                      'rounded-pill border px-2 py-0.5 text-[10px] tracking-wide uppercase',
                      STATUS[campaign.status].tone,
                    )}
                  >
                    {STATUS[campaign.status].label}
                  </span>
                </p>
                <p className="text-caelens-muted mt-1 text-xs">{describe(campaign)}</p>
              </div>

              {campaign.status === 'DRAFT' &&
                (confirming === campaign.id ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm text-white">
                      Send to {people(campaigns.subscriberCount)}? This cannot be undone.
                    </p>
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      onClick={() =>
                        void run(
                          campaign.id,
                          () => adminFetch(`${BASE}/${campaign.id}/send`, { method: 'POST' }),
                          'Sending has started.',
                        )
                      }
                    >
                      {busy === campaign.id && <Spinner className="size-3.5" label="Sending" />}
                      Send now
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                      Not yet
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditing(campaign)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() =>
                        void run(
                          campaign.id,
                          () => adminFetch(`${BASE}/${campaign.id}/test`, { method: 'POST' }),
                          'A test copy is on its way to your own email.',
                        )
                      }
                    >
                      Email me a test
                    </Button>
                    {canSend && (
                      <Button
                        size="sm"
                        disabled={campaigns.subscriberCount === 0}
                        onClick={() => setConfirming(campaign.id)}
                      >
                        Send
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => {
                        if (!window.confirm(`Delete the draft "${campaign.subject}"?`)) return;
                        void run(
                          campaign.id,
                          () => adminFetch(`${BASE}/${campaign.id}`, { method: 'DELETE' }),
                          'Draft deleted.',
                        );
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                ))}

              {campaign.status === 'SENT' && campaign.failedCount > 0 && canSend && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(
                      campaign.id,
                      () => adminFetch(`${BASE}/${campaign.id}/retry`, { method: 'POST' }),
                      'Trying the failed ones again.',
                    )
                  }
                >
                  Retry the {campaign.failedCount} that failed
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function describe(campaign: Campaign): string {
  if (campaign.status === 'DRAFT') return `Written ${formatDateTime(campaign.createdAt)}`;

  const parts = [`${campaign.sentCount} of ${campaign.recipientCount} sent`];
  if (campaign.failedCount > 0) parts.push(`${campaign.failedCount} failed`);
  if (campaign.skippedCount > 0) parts.push(`${campaign.skippedCount} unsubscribed first`);
  if (campaign.sentAt) parts.push(formatDateTime(campaign.sentAt));
  return parts.join(' · ');
}

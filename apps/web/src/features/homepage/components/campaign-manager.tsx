'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { CalendarPlus, Pin, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import { revalidateHomepage } from '@/features/homepage/actions';
import type {
  ActiveOverride,
  AdminCampaign,
  CampaignStatus,
  SceneTheme,
} from '@/features/homepage/campaign-admin-types';
import { CampaignForm, type ProductOption } from '@/features/homepage/components/campaign-form';
import type { HeroAsset } from '@/features/homepage/types';
import { cn } from '@/lib/utils';
import { formatDateTime, formatDayMonthTime } from '@/lib/format';

const STATUS_STYLES: Record<CampaignStatus, string> = {
  DRAFT: 'border-white/20 bg-white/5 text-caelens-muted',
  PUBLISHED: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  PAUSED: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  ARCHIVED: 'border-caelens-line bg-white/5 text-caelens-muted',
};

/** Local midnight-safe default for a pin: a day from now, as a form value. */
function defaultExpiry(): string {
  const when = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}T${pad(
    when.getHours(),
  )}:${pad(when.getMinutes())}`;
}

function formatRange(startAt: string, endAt: string): string {
  return `${formatDayMonthTime(startAt)} → ${formatDayMonthTime(endAt)}`;
}

/**
 * The Homepage Experience Manager's campaign list.
 *
 * Mutations go straight to the API from the browser with the session cookie,
 * then ask Next to re-render the page and drop the storefront's cached hero.
 * Keeping the server as the source of truth — rather than patching a local
 * copy of the list — means the "live now" badge is always the selection
 * engine's answer and never this component's guess at it.
 */
export function CampaignManager({
  campaigns,
  garments,
  backdrops,
  themes,
  products,
  override,
}: {
  campaigns: AdminCampaign[];
  garments: HeroAsset[];
  backdrops: HeroAsset[];
  themes: SceneTheme[];
  products: ProductOption[];
  override: ActiveOverride | null;
}) {
  const router = useRouter();

  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const [pinning, setPinning] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(key: string, action: () => Promise<unknown>, message: string) {
    setBusy(key);
    setError(null);
    setNotice(null);

    try {
      await action();
      await revalidateHomepage();
      setNotice(message);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  function onSaved(message: string) {
    setEditing(null);
    setError(null);
    setNotice(message);
    void revalidateHomepage().then(() => router.refresh());
  }

  const canCreate = garments.length > 0;

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Campaigns</h2>
          <p className="text-caelens-muted mt-1 max-w-2xl text-sm">
            Each campaign is a complete hero: a garment, a backdrop, the words beside it and where
            the button goes. Publish as many as you like — the rail on the homepage shows the first
            four, and the rotation settings below decide which one leads.
          </p>
        </div>

        {editing === null && (
          <Button onClick={() => setEditing('new')} disabled={!canCreate}>
            <Plus className="size-4" aria-hidden />
            New campaign
          </Button>
        )}
      </header>

      {!canCreate && (
        <Alert tone="info">
          Upload a garment image first — a campaign is built around one, so there is nothing to
          create until then.
        </Alert>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {override && (
        <Alert tone="info">
          <strong className="text-white">{override.campaign.name}</strong> is pinned to the homepage
          until {formatDateTime(override.expiresAt)}. Rotation and schedules are ignored while it
          is.
          {override.note ? <span className="block text-xs">“{override.note}”</span> : null}
          <button
            type="button"
            className="text-caelens-gold mt-2 block text-xs underline disabled:opacity-50"
            disabled={busy === `unpin-${override.id}`}
            onClick={() =>
              run(
                `unpin-${override.id}`,
                () => adminFetch(`/admin/homepage/overrides/${override.id}`, { method: 'DELETE' }),
                'Pin lifted. Schedules and rotation decide the hero again.',
              )
            }
          >
            Lift the pin now
          </button>
        </Alert>
      )}

      {editing === 'new' && (
        <CampaignForm
          campaign={null}
          garments={garments}
          backdrops={backdrops}
          themes={themes}
          products={products}
          onSaved={onSaved}
          onCancel={() => setEditing(null)}
        />
      )}

      {campaigns.length === 0 && editing !== 'new' && canCreate && (
        <p className="text-caelens-muted border-caelens-line rounded-2xl border border-dashed p-10 text-center text-sm">
          No campaigns yet. The storefront is showing whichever hero images are live.
        </p>
      )}

      <ul className="space-y-4">
        {campaigns.map((campaign) => {
          if (editing === campaign.id) {
            return (
              <li key={campaign.id}>
                <CampaignForm
                  campaign={campaign}
                  garments={garments}
                  backdrops={backdrops}
                  themes={themes}
                  products={products}
                  onSaved={onSaved}
                  onCancel={() => setEditing(null)}
                />
              </li>
            );
          }

          return (
            <li
              key={campaign.id}
              className={cn(
                'bg-caelens-surface/40 rounded-2xl border p-5',
                campaign.isLive ? 'border-caelens-gold/40' : 'border-caelens-line',
              )}
            >
              <div className="flex flex-wrap items-start gap-5">
                <div className="bg-caelens-bg border-caelens-line relative size-20 shrink-0 overflow-hidden rounded-xl border">
                  <Image
                    src={campaign.garmentAsset.imageUrl}
                    alt=""
                    fill
                    sizes="80px"
                    className="object-contain p-1"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-medium text-white">{campaign.name}</h3>

                    <span
                      className={cn(
                        'rounded-pill border px-2 py-0.5 text-[10px] tracking-wide uppercase',
                        STATUS_STYLES[campaign.status],
                      )}
                    >
                      {campaign.status}
                    </span>

                    {campaign.isLive && (
                      <span className="rounded-pill border-caelens-gold/40 bg-caelens-gold/15 text-caelens-gold border px-2 py-0.5 text-[10px] tracking-wide uppercase">
                        Live now
                      </span>
                    )}
                  </div>

                  <p className="text-caelens-muted mt-1 text-sm">
                    {campaign.headingTop} {campaign.headingBottom}
                  </p>

                  <dl className="text-caelens-muted mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    <Detail label="Button">{campaign.buttonUrl}</Detail>
                    <Detail label="Priority">{campaign.priority}</Detail>
                    <Detail label="Rotation">
                      {campaign.isEligibleForRotation ? `weight ${campaign.rotationWeight}` : 'off'}
                    </Detail>
                    <Detail label="Shown">
                      {campaign._count.history} {campaign._count.history === 1 ? 'time' : 'times'}
                    </Detail>
                    {campaign.product && <Detail label="Product">{campaign.product.name}</Detail>}
                    {campaign.theme && <Detail label="Theme">{campaign.theme.name}</Detail>}
                  </dl>

                  {campaign.schedules.length > 0 && (
                    <ul className="mt-3 space-y-1">
                      {campaign.schedules.map((schedule) => (
                        <li
                          key={schedule.id}
                          className="text-caelens-muted flex items-center gap-2 text-xs"
                        >
                          <span className="font-mono">
                            {formatRange(schedule.startAt, schedule.endAt)}
                          </span>
                          <button
                            type="button"
                            aria-label="Remove this window"
                            className="text-caelens-muted transition-colors hover:text-red-300 disabled:opacity-50"
                            disabled={busy === `schedule-${schedule.id}`}
                            onClick={() =>
                              run(
                                `schedule-${schedule.id}`,
                                () =>
                                  adminFetch(`/admin/homepage/schedules/${schedule.id}`, {
                                    method: 'DELETE',
                                  }),
                                'Window removed.',
                              )
                            }
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(campaign.id)}>
                    Edit
                  </Button>

                  {campaign.status === 'PUBLISHED' ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy === `status-${campaign.id}`}
                      onClick={() =>
                        run(
                          `status-${campaign.id}`,
                          () =>
                            adminFetch(`/admin/homepage/campaigns/${campaign.id}/status`, {
                              method: 'POST',
                              json: { status: 'PAUSED' },
                            }),
                          `"${campaign.name}" paused.`,
                        )
                      }
                    >
                      {busy === `status-${campaign.id}` && <Spinner />}
                      Pause
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={busy === `status-${campaign.id}`}
                      onClick={() =>
                        run(
                          `status-${campaign.id}`,
                          () =>
                            adminFetch(`/admin/homepage/campaigns/${campaign.id}/status`, {
                              method: 'POST',
                              json: { status: 'PUBLISHED' },
                            }),
                          `"${campaign.name}" published.`,
                        )
                      }
                    >
                      {busy === `status-${campaign.id}` && <Spinner />}
                      Publish
                    </Button>
                  )}

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setScheduling((current) => (current === campaign.id ? null : campaign.id))
                    }
                  >
                    <CalendarPlus className="size-4" aria-hidden />
                    Window
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={campaign.status !== 'PUBLISHED'}
                    title={
                      campaign.status === 'PUBLISHED'
                        ? undefined
                        : 'Publish the campaign before pinning it.'
                    }
                    onClick={() =>
                      setPinning((current) => (current === campaign.id ? null : campaign.id))
                    }
                  >
                    <Pin className="size-4" aria-hidden />
                    Pin
                  </Button>
                </div>
              </div>

              {scheduling === campaign.id && (
                <ScheduleForm
                  busy={busy === `add-schedule-${campaign.id}`}
                  onCancel={() => setScheduling(null)}
                  onSubmit={(startAt, endAt) =>
                    run(
                      `add-schedule-${campaign.id}`,
                      () =>
                        adminFetch(`/admin/homepage/campaigns/${campaign.id}/schedules`, {
                          method: 'POST',
                          json: {
                            startAt: new Date(startAt).toISOString(),
                            endAt: new Date(endAt).toISOString(),
                          },
                        }),
                      `"${campaign.name}" will show in that window.`,
                    ).then(() => setScheduling(null))
                  }
                />
              )}

              {pinning === campaign.id && (
                <PinForm
                  busy={busy === `pin-${campaign.id}`}
                  onCancel={() => setPinning(null)}
                  onSubmit={(expiresAt, note) =>
                    run(
                      `pin-${campaign.id}`,
                      () =>
                        adminFetch('/admin/homepage/overrides', {
                          method: 'POST',
                          json: {
                            campaignId: campaign.id,
                            expiresAt: new Date(expiresAt).toISOString(),
                            note: note || undefined,
                          },
                        }),
                      `"${campaign.name}" is pinned to the homepage.`,
                    ).then(() => setPinning(null))
                  }
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex gap-1.5">
      <dt className="text-caelens-cream/30">{label}</dt>
      <dd>{children}</dd>
    </span>
  );
}

/** Gives a campaign a window. Both ends are required; the API rejects a window that ends first. */
function ScheduleForm({
  busy,
  onCancel,
  onSubmit,
}: {
  busy: boolean;
  onCancel: () => void;
  onSubmit: (startAt: string, endAt: string) => void;
}) {
  const [startAt, setStartAt] = useState(defaultExpiry);
  const [endAt, setEndAt] = useState('');

  return (
    <div className="border-caelens-line mt-5 grid gap-4 border-t pt-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Field label="Starts" name="startAt">
        {({ inputId }) => (
          <Input
            id={inputId}
            type="datetime-local"
            value={startAt}
            onChange={(event) => setStartAt(event.target.value)}
          />
        )}
      </Field>

      <Field label="Ends" name="endAt">
        {({ inputId }) => (
          <Input
            id={inputId}
            type="datetime-local"
            value={endAt}
            onChange={(event) => setEndAt(event.target.value)}
          />
        )}
      </Field>

      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={busy || !startAt || !endAt}
          onClick={() => onSubmit(startAt, endAt)}
        >
          {busy && <Spinner />}
          Add window
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * Pins a campaign.
 *
 * An expiry is required rather than optional: a pin with no end is how a
 * "just for today" homepage becomes the homepage for a year.
 */
function PinForm({
  busy,
  onCancel,
  onSubmit,
}: {
  busy: boolean;
  onCancel: () => void;
  onSubmit: (expiresAt: string, note: string) => void;
}) {
  const [expiresAt, setExpiresAt] = useState(defaultExpiry);
  const [note, setNote] = useState('');

  return (
    <div className="border-caelens-line mt-5 grid gap-4 border-t pt-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Field
        label="Pin until"
        name="expiresAt"
        hint="Required. Rotation resumes on its own afterwards."
      >
        {({ inputId, describedBy }) => (
          <Input
            id={inputId}
            aria-describedby={describedBy}
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
          />
        )}
      </Field>

      <Field label="Why (optional)" name="note">
        {({ inputId }) => (
          <Input
            id={inputId}
            value={note}
            maxLength={300}
            placeholder="Diwali sale"
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>

      <div className="flex gap-2">
        <Button size="sm" disabled={busy || !expiresAt} onClick={() => onSubmit(expiresAt, note)}>
          {busy && <Spinner />}
          Pin it
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

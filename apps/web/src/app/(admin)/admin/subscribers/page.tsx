import type { Metadata } from 'next';
import Link from 'next/link';

import { ExportSubscribers } from '@/features/admin-newsletter/components/export-button';
import { EraseSubscriber } from '@/features/admin-newsletter/components/subscriber-actions';
import { getSubscribers } from '@/features/admin-newsletter/server';
import type { NewsletterStatus } from '@/features/admin-newsletter/types';
import { Alert } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Newsletter' };
export const dynamic = 'force-dynamic';

const STATUS: Record<NewsletterStatus, { label: string; tone: string }> = {
  CONFIRMED: {
    label: 'Subscribed',
    tone: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  },
  PENDING: { label: 'Not confirmed', tone: 'border-amber-400/30 bg-amber-400/10 text-amber-200' },
  UNSUBSCRIBED: {
    label: 'Unsubscribed',
    tone: 'border-caelens-line bg-white/5 text-caelens-muted',
  },
};

const FILTERS: Array<{ label: string; status?: NewsletterStatus }> = [
  { label: 'All' },
  { label: 'Subscribed', status: 'CONFIRMED' },
  { label: 'Not confirmed', status: 'PENDING' },
  { label: 'Unsubscribed', status: 'UNSUBSCRIBED' },
];

const date = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export default async function AdminSubscribersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const query = await searchParams;
  const page = Number.parseInt(query.page ?? '1', 10) || 1;
  const result = await getSubscribers({ q: query.q, status: query.status, page });

  return (
    <div className="max-w-5xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Newsletter</h1>
        <p className="text-caelens-muted mt-2 max-w-2xl text-sm">
          People who asked for it from the homepage. Each is emailed a link and counts as subscribed
          only once they follow it; only those may be mailed. Write and send to them under{' '}
          <Link href="/admin/campaigns" className="underline">
            Campaigns
          </Link>
          . The export carries each person&rsquo;s own unsubscribe link, should you use another
          tool.
        </p>
      </div>

      {!result ? (
        <Alert tone="error">The list could not be loaded. Refresh to try again.</Alert>
      ) : (
        <>
          <dl className="grid gap-4 sm:grid-cols-3">
            <Stat label="Subscribed" value={result.counts.confirmed} />
            <Stat
              label="Not confirmed"
              value={result.counts.pending}
              hint="Asked, but have not followed the link. Never mailed."
            />
            <Stat label="Unsubscribed" value={result.counts.unsubscribed} />
          </dl>

          <div className="flex flex-wrap items-start justify-between gap-4">
            <form className="flex flex-wrap gap-3" action="/admin/subscribers">
              <input
                type="search"
                name="q"
                defaultValue={query.q ?? ''}
                placeholder="Part of an email address"
                aria-label="Search subscribers"
                className="placeholder:text-caelens-cream/30 focus:border-caelens-gold/60 focus:ring-caelens-gold/40 border-caelens-line w-full max-w-xs rounded-xl border bg-white/[0.04] px-4 py-2.5 text-sm text-white focus:ring-2 focus:outline-none"
              />
              {query.status && <input type="hidden" name="status" value={query.status} />}
              <button
                type="submit"
                className="rounded-pill border border-white/20 px-5 py-2.5 text-sm text-white transition-colors hover:border-white/40"
              >
                Search
              </button>
            </form>

            <ExportSubscribers disabled={result.counts.confirmed === 0} />
          </div>

          <nav className="flex flex-wrap gap-2" aria-label="Filter by status">
            {FILTERS.map((filter) => {
              const params = new URLSearchParams();
              if (query.q) params.set('q', query.q);
              if (filter.status) params.set('status', filter.status);
              const active = (query.status ?? '') === (filter.status ?? '');

              return (
                <Link
                  key={filter.label}
                  href={`/admin/subscribers${params.toString() ? `?${params.toString()}` : ''}`}
                  className={cn(
                    'rounded-pill border px-4 py-1.5 text-xs transition-colors',
                    active
                      ? 'border-caelens-gold/50 text-caelens-gold'
                      : 'text-caelens-muted border-caelens-line hover:border-white/30',
                  )}
                >
                  {filter.label}
                </Link>
              );
            })}
          </nav>

          {result.items.length === 0 ? (
            <p className="text-caelens-muted border-caelens-line rounded-2xl border border-dashed p-12 text-center text-sm">
              {query.q || query.status ? 'No subscribers match.' : 'Nobody has signed up yet.'}
            </p>
          ) : (
            <ul className="space-y-3">
              {result.items.map((subscriber) => (
                <li
                  key={subscriber.id}
                  className="bg-caelens-surface/40 border-caelens-line flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm text-white">{subscriber.email}</span>
                      <span
                        className={cn(
                          'rounded-pill border px-2 py-0.5 text-[10px] tracking-wide uppercase',
                          STATUS[subscriber.status].tone,
                        )}
                      >
                        {STATUS[subscriber.status].label}
                      </span>
                    </p>
                    <p className="text-caelens-muted mt-1 text-xs">
                      Asked {date(subscriber.createdAt)}
                      {subscriber.confirmedAt && ` · confirmed ${date(subscriber.confirmedAt)}`}
                      {subscriber.unsubscribedAt && ` · left ${date(subscriber.unsubscribedAt)}`}
                      {` · from ${subscriber.source}`}
                    </p>
                  </div>

                  <EraseSubscriber id={subscriber.id} email={subscriber.email} />
                </li>
              ))}
            </ul>
          )}

          {result.meta.totalPages > 1 && (
            <nav className="flex items-center justify-between text-sm">
              <PageLink query={query} page={page - 1} disabled={page <= 1} label="Previous" />
              <span className="text-caelens-muted text-xs">
                Page {result.meta.page} of {result.meta.totalPages}
              </span>
              <PageLink
                query={query}
                page={page + 1}
                disabled={!result.meta.hasNextPage}
                label="Next"
              />
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="bg-caelens-surface/40 border-caelens-line rounded-2xl border p-5">
      <dt className="text-caelens-muted text-xs tracking-wide">{label}</dt>
      <dd className="mt-2 text-2xl font-semibold text-white tabular-nums">{value}</dd>
      {hint && <p className="text-caelens-cream/30 mt-1 text-[11px]">{hint}</p>}
    </div>
  );
}

function PageLink({
  query,
  page,
  disabled,
  label,
}: {
  query: { q?: string; status?: string };
  page: number;
  disabled: boolean;
  label: string;
}) {
  const className = 'rounded-pill border border-caelens-line px-5 py-2 text-xs';
  if (disabled) {
    return <span className={cn(className, 'text-caelens-cream/25')}>{label}</span>;
  }

  const params = new URLSearchParams();
  if (query.q) params.set('q', query.q);
  if (query.status) params.set('status', query.status);
  if (page > 1) params.set('page', String(page));

  return (
    <Link
      href={`/admin/subscribers${params.toString() ? `?${params.toString()}` : ''}`}
      className={cn(className, 'text-white transition-colors hover:border-white/40')}
    >
      {label}
    </Link>
  );
}

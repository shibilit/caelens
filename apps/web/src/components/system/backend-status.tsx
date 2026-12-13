import type { HealthResponse } from '@caelens/shared';

import { apiFetch, ApiError } from '@/lib/api-client';

type Probe = { reachable: true; health: HealthResponse } | { reachable: false; reason: string };

async function probeApi(): Promise<Probe> {
  try {
    const health = await apiFetch<HealthResponse>('/health', {
      cache: 'no-store',
      timeoutMs: 4000,
    });
    return { reachable: true, health };
  } catch (error) {
    const reason =
      error instanceof ApiError
        ? `${error.status} ${error.message}`
        : error instanceof Error
          ? error.message
          : 'Unknown error';
    return { reachable: false, reason };
  }
}

function StatusDot({ ok }: { ok: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-2 rounded-full ${ok ? 'bg-emerald-400' : 'bg-red-400'}`}
    />
  );
}

function Row({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="border-caelens-line flex items-center justify-between gap-6 border-b py-2.5 last:border-b-0">
      <dt className="text-caelens-muted text-sm">{label}</dt>
      <dd className="text-caelens-cream flex items-center gap-2 font-mono text-sm">
        {ok !== undefined && <StatusDot ok={ok} />}
        {value}
      </dd>
    </div>
  );
}

/**
 * Server component. Renders on every request and proves, end to end, that the
 * Next.js app can reach the NestJS API and that the API can reach PostgreSQL.
 */
export async function BackendStatus() {
  const probe = await probeApi();

  return (
    <section
      aria-labelledby="system-status-heading"
      className="bg-caelens-surface/70 border-caelens-line w-full max-w-xl rounded-2xl border p-6 backdrop-blur-sm sm:p-8"
    >
      <header className="mb-5 flex items-center justify-between gap-4">
        <h2
          id="system-status-heading"
          className="text-caelens-gold text-xs font-medium tracking-[0.2em] uppercase"
        >
          System status
        </h2>
        <span className="rounded-pill text-caelens-muted border-caelens-line border px-3 py-1 text-[11px] tracking-wider uppercase">
          Milestone 1
        </span>
      </header>

      {probe.reachable ? (
        <dl>
          <Row label="API" value={probe.health.status} ok={probe.health.status === 'ok'} />
          <Row
            label="Database"
            value={
              probe.health.dependencies.database.latencyMs !== undefined
                ? `${probe.health.dependencies.database.status} · ${probe.health.dependencies.database.latencyMs} ms`
                : probe.health.dependencies.database.status
            }
            ok={probe.health.dependencies.database.status === 'ok'}
          />
          <Row label="Service" value={`${probe.health.service} v${probe.health.version}`} />
          <Row label="Environment" value={probe.health.environment} />
          <Row label="Uptime" value={`${probe.health.uptimeSeconds}s`} />
        </dl>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-red-300">
            <StatusDot ok={false} />
            API unreachable
          </div>
          <p className="text-caelens-muted font-mono text-xs leading-relaxed">{probe.reason}</p>
          <p className="text-caelens-muted text-sm">
            Start the database with <code className="text-caelens-gold">pnpm db:up</code>, then the
            API with <code className="text-caelens-gold">pnpm dev:api</code>.
          </p>
        </div>
      )}
    </section>
  );
}

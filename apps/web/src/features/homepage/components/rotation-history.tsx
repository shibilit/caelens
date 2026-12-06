import type { RotationHistoryRow, SelectionMode } from '@/features/homepage/campaign-admin-types';
import { formatDateTime } from '@/lib/format';

const MODE_LABELS: Record<SelectionMode, string> = {
  OVERRIDE: 'Pinned',
  SCHEDULED: 'Scheduled',
  ROTATION: 'Rotation',
  FALLBACK: 'Fallback',
};

/**
 * What the homepage has shown, and why it showed it.
 *
 * This is the answer to "why is that on the homepage?", which is otherwise
 * guesswork once pins, windows and rotation are all in play. One row per
 * period, so it is also a record of whether rotation is actually spreading
 * campaigns out.
 */
export function RotationHistory({ rows }: { rows: RotationHistoryRow[] }) {
  return (
    <section className="space-y-6">
      <header>
        <h2 className="text-xl font-semibold text-white">What has been shown</h2>
        <p className="text-caelens-cream/55 mt-1 max-w-2xl text-sm">
          One line per period, newest first. The period key is what the storefront caches against.
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="text-caelens-cream/45 rounded-2xl border border-dashed border-white/12 p-10 text-center text-sm">
          Nothing recorded yet. The first visit to the homepage writes the first line.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-caelens-cream/45 border-b border-white/8 text-left text-xs">
                <th className="px-5 py-3 font-normal">Period</th>
                <th className="px-5 py-3 font-normal">Campaign</th>
                <th className="px-5 py-3 font-normal">Chosen by</th>
                <th className="px-5 py-3 font-normal">At</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-white/5 last:border-0">
                  <td className="text-caelens-cream/70 px-5 py-3 font-mono text-xs">
                    {row.periodKey}
                  </td>
                  <td className="px-5 py-3 text-white">{row.campaign.name}</td>
                  <td className="text-caelens-cream/60 px-5 py-3 text-xs">
                    {MODE_LABELS[row.mode]}
                  </td>
                  <td className="text-caelens-cream/45 px-5 py-3 text-xs">
                    {formatDateTime(row.selectedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

'use client';

import Link from 'next/link';
import { Ruler, X } from 'lucide-react';
import { RETURN_WINDOW_DAYS } from '@caelens/shared';
import { useRef, useState } from 'react';

import { toCentimetres, type SizeChart } from '@/features/catalogue/size-guide';
import { cn } from '@/lib/utils';

/**
 * The size guide, behind a link beside the sizes.
 *
 * A native `<dialog>` opened with `showModal()`: the browser makes the page
 * behind it inert, keeps focus inside, closes it on Escape and puts focus
 * back on the link afterwards — none of which needs reimplementing here.
 */
export function SizeGuide({
  chart,
  selectedSize,
}: {
  chart: SizeChart;
  selectedSize: string | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [unit, setUnit] = useState<'in' | 'cm'>('in');

  const show = (inches: number) => (unit === 'in' ? `${inches}` : `${toCentimetres(inches)}`);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="text-caelens-muted hover:text-caelens-cream inline-flex items-center gap-1.5 text-xs underline-offset-4 transition-colors hover:underline"
      >
        <Ruler className="size-3.5" aria-hidden />
        Size guide
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="size-guide-title"
        // A click on the backdrop lands on the dialog itself, not its
        // contents: that is the cue to close.
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="bg-caelens-bg text-caelens-cream border-caelens-line m-auto w-[min(92vw,34rem)] rounded-2xl border p-0 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <div className="p-6 sm:p-8">
          <header className="flex items-start justify-between gap-4">
            <div>
              <p className="text-caelens-gold text-[11px] tracking-[0.3em] uppercase">Size guide</p>
              <h2 id="size-guide-title" className="mt-2 text-2xl font-semibold text-white">
                {chart.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Close the size guide"
              className="text-caelens-muted -mr-1 rounded p-1 transition-colors hover:text-white"
            >
              <X className="size-5" />
            </button>
          </header>

          <div className="mt-6 flex items-center justify-between gap-4">
            <p className="text-caelens-muted text-xs">
              {chart.howMeasured} In {unit === 'in' ? 'inches' : 'centimetres'}.
            </p>

            <div
              className="border-caelens-line flex shrink-0 rounded-lg border p-0.5 text-xs"
              role="radiogroup"
              aria-label="Units"
            >
              {(['in', 'cm'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={unit === option}
                  onClick={() => setUnit(option)}
                  className={cn(
                    'rounded-md px-2.5 py-1 transition-colors',
                    unit === option
                      ? 'bg-caelens-cream text-caelens-bg font-medium'
                      : 'text-caelens-muted hover:text-white',
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                {chart.title} measurements in {unit === 'in' ? 'inches' : 'centimetres'}
              </caption>
              <thead>
                <tr className="text-caelens-muted border-caelens-line border-b text-left text-xs">
                  <th scope="col" className="py-2.5 pr-4 font-normal">
                    Size
                  </th>
                  {chart.columns.map((column) => (
                    <th key={column.key} scope="col" className="py-2.5 pr-4 font-normal">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chart.rows.map((row) => {
                  const current = row.size === selectedSize;
                  return (
                    <tr
                      key={row.size}
                      aria-current={current ? 'true' : undefined}
                      className={cn(
                        'border-caelens-line border-b',
                        current && 'bg-caelens-gold/[0.08]',
                      )}
                    >
                      <th
                        scope="row"
                        className={cn(
                          'py-2.5 pr-4 text-left font-medium',
                          current ? 'text-caelens-gold' : 'text-white',
                        )}
                      >
                        {row.size}
                      </th>
                      {chart.columns.map((column) => (
                        <td
                          key={column.key}
                          className="text-caelens-cream/80 py-2.5 pr-4 tabular-nums"
                        >
                          {show(row.values[column.key] ?? 0)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <dl className="mt-6 space-y-1.5 text-xs">
            {chart.columns.map((column) => (
              <div key={column.key} className="flex gap-2">
                <dt className="text-caelens-muted w-16 shrink-0">{column.label}</dt>
                <dd className="text-caelens-muted">{column.hint}</dd>
              </div>
            ))}
          </dl>

          <p className="text-caelens-muted border-caelens-line mt-6 border-t pt-4 text-xs">
            Between two sizes? Take the larger. If the fit is still wrong, you can ask to return it
            within {RETURN_WINDOW_DAYS} days of delivery —{' '}
            <Link href="/return-policy" className="text-caelens-gold underline">
              return policy
            </Link>
            .
          </p>
        </div>
      </dialog>
    </>
  );
}

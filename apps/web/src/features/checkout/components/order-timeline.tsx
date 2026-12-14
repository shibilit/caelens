'use client';

import {
  Check,
  House,
  MapPin,
  Minus,
  Package,
  Plus,
  ReceiptText,
  Truck,
  Undo2,
  X,
} from 'lucide-react';
import { useState } from 'react';

import { buildTimeline, type Stage, type StageKey } from '@/features/checkout/timeline';
import type { Order } from '@/features/checkout/types';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

const ICONS: Record<StageKey, typeof Truck> = {
  ordered: ReceiptText,
  confirmed: Check,
  packed: Package,
  shipped: Truck,
  out: MapPin,
  delivered: House,
  cancelled: X,
  returned: Undo2,
};

/** How long the line takes to travel from one stage to the next. */
const STEP_SECONDS = 0.45;

/**
 * An order's progress, top to bottom.
 *
 * The line draws itself down to wherever the order really is and stops there.
 * Each stage it has reached opens to show what was recorded, with the date,
 * time and place.
 */
export function OrderTimeline({ order }: { order: Order }) {
  const stages = buildTimeline(order);
  const current =
    stages.find((stage) => stage.state === 'current' || stage.state === 'stopped') ??
    stages[stages.length - 1]!;

  // Open where the order is, until the customer opens something else.
  const [chosen, setChosen] = useState<StageKey | null | undefined>(undefined);
  const open = chosen === undefined ? current.key : chosen;

  return (
    <ol>
      {stages.map((stage, index) => (
        <Row
          key={stage.key}
          stage={stage}
          delay={index * STEP_SECONDS}
          next={stages[index + 1]}
          open={open === stage.key}
          onToggle={() => setChosen(open === stage.key ? null : stage.key)}
        />
      ))}
    </ol>
  );
}

function Row({
  stage,
  next,
  delay,
  open,
  onToggle,
}: {
  stage: Stage;
  next: Stage | undefined;
  delay: number;
  open: boolean;
  onToggle: () => void;
}) {
  const Icon = ICONS[stage.key];
  const reached = stage.state !== 'upcoming';
  const expandable = reached && stage.updates.length > 0;
  const panelId = `stage-${stage.key}`;

  return (
    <li
      aria-current={stage.state === 'current' ? 'step' : undefined}
      className="relative flex gap-5 pb-7 last:pb-0"
    >
      {/* The line to the next stage: grey underneath, drawn over in ink if reached. */}
      {next && (
        <span aria-hidden className="bg-caelens-line absolute top-10 bottom-0 left-5 w-px">
          {next.state !== 'upcoming' && (
            <span
              className="bg-caelens-ink absolute inset-0 origin-top animate-[timeline-draw_0.45s_linear_both]"
              style={{ animationDelay: `${delay}s` }}
            />
          )}
        </span>
      )}

      <span className="relative size-10 shrink-0">
        {stage.state === 'current' && (
          <span
            aria-hidden
            className="border-caelens-ink absolute inset-0 animate-[timeline-pulse_2s_ease-out_infinite] rounded-full border opacity-0"
            style={{ animationDelay: `${delay}s` }}
          />
        )}
        <span
          className={cn(
            'relative flex size-10 items-center justify-center rounded-full border',
            reached
              ? 'bg-caelens-ink border-caelens-ink text-caelens-light animate-[timeline-arrive_0.35s_ease-out_both]'
              : 'bg-caelens-bg border-caelens-line text-caelens-muted',
          )}
          style={reached ? { animationDelay: `${delay}s` } : undefined}
        >
          <Icon className="size-4" strokeWidth={1.4} aria-hidden />
        </span>
      </span>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          disabled={!expandable}
          aria-expanded={expandable ? open : undefined}
          aria-controls={expandable ? panelId : undefined}
          onClick={onToggle}
          className="flex min-h-10 w-full items-center justify-between gap-4 text-left"
        >
          <span>
            <span
              className={cn(
                'block text-sm',
                stage.state === 'current' || stage.state === 'stopped' ? 'font-medium' : '',
                reached ? 'text-caelens-ink' : 'text-caelens-muted',
              )}
            >
              {stage.label}
              {stage.state === 'current' && <span className="sr-only">, where your order is</span>}
            </span>
            {reached && stage.at && (
              <span className="text-caelens-muted block text-xs">{formatDateTime(stage.at)}</span>
            )}
          </span>
          {expandable &&
            (open ? (
              <Minus className="size-4 shrink-0" strokeWidth={1.3} aria-hidden />
            ) : (
              <Plus className="size-4 shrink-0" strokeWidth={1.3} aria-hidden />
            ))}
        </button>

        {expandable && open && (
          <ul id={panelId} className="border-caelens-line mt-2 space-y-3 border-t pt-3">
            {stage.updates.map((update) => (
              <li key={update.id} className="text-sm">
                <p>{update.text}</p>
                <p className="text-caelens-muted text-xs">
                  {formatDateTime(update.at)}
                  {update.location ? ` · ${update.location}` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

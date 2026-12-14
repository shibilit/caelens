import type { Order, TrackingUpdate } from '@/features/checkout/types';

export type StageKey =
  'ordered' | 'confirmed' | 'packed' | 'shipped' | 'out' | 'delivered' | 'cancelled' | 'returned';

export interface StageUpdate {
  id: string;
  at: string;
  text: string;
  location: string | null;
}

export interface Stage {
  key: StageKey;
  label: string;
  /** When the order reached it, if that was recorded. */
  at: string | null;
  /** `done` is behind, `current` is where the order is, `stopped` is where it ended badly. */
  state: 'done' | 'current' | 'upcoming' | 'stopped';
  updates: StageUpdate[];
}

/** The journey of an order that goes well, in order. */
const JOURNEY: Array<{ key: StageKey; label: string }> = [
  { key: 'ordered', label: 'Ordered' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out', label: 'Out for delivery' },
  { key: 'delivered', label: 'Delivered' },
];

const SHIPPED = 3;
const OUT = 4;

/**
 * An event is written in the same step as the time it belongs to, but by the
 * database's clock rather than the server's, so the two can differ slightly.
 */
const CLOCK_SLACK_MS = 2000;

/**
 * Where an order is, worked out from what has actually been recorded about it.
 *
 * A stage the order has passed counts as done even when no time was written
 * down for it — staff can move an order on without recording every step — but
 * no time is ever made up for one.
 */
export function buildTimeline(order: Order): Stage[] {
  const { tracking } = order;
  const outAt =
    tracking.updates.find((update) => update.status === 'OUT_FOR_DELIVERY')?.occurredAt ?? null;
  const times = [
    order.placedAt,
    order.confirmedAt,
    tracking.packedAt,
    tracking.shippedAt,
    outAt,
    tracking.deliveredAt,
  ];

  const reached = Math.max(
    reachedByStatus(order.status),
    ...times.map((at, index) => (at ? index : 0)),
  );

  const returnedToSender = tracking.updates.some((update) => update.status === 'RTO');
  const ending = endingOf(order, returnedToSender);
  // A parcel on its way back never gets further than having been shipped.
  const last = ending ? Math.min(reached, returnedToSender ? SHIPPED : reached) : reached;

  const stages: Stage[] = JOURNEY.map(({ key, label }, index) => ({
    key,
    label,
    at: times[index] ?? null,
    state: index < last ? 'done' : index === last ? 'current' : 'upcoming',
    updates: [],
  }));

  // Delivered is the end of the road, not somewhere the order is waiting.
  if (order.status === 'DELIVERED') stages[stages.length - 1]!.state = 'done';

  if (ending) {
    stages.length = last + 1;
    stages[last]!.state = 'done';
    stages.push({ ...ending, state: 'stopped', updates: [] });
  }

  file(order, stages);
  return stages;
}

function reachedByStatus(status: Order['status']): number {
  switch (status) {
    case 'CONFIRMED':
    case 'PROCESSING':
      return 1;
    case 'DISPATCHED':
      return SHIPPED;
    case 'DELIVERED':
    case 'RETURNED':
      return JOURNEY.length - 1;
    default:
      return 0;
  }
}

/** The stage that cuts a journey short, or follows it, if there is one. */
function endingOf(
  order: Order,
  returnedToSender: boolean,
): { key: StageKey; label: string; at: string | null } | null {
  if (order.status === 'CANCELLED') {
    return { key: 'cancelled', label: 'Cancelled', at: order.cancelledAt };
  }

  if (returnedToSender) {
    const at = order.tracking.updates.find((update) => update.status === 'RTO')?.occurredAt;
    return { key: 'returned', label: 'Returned to sender', at: at ?? null };
  }

  return order.status === 'RETURNED' ? { key: 'returned', label: 'Returned', at: null } : null;
}

/** Puts every recorded update under the stage it happened in. */
function file(order: Order, stages: Stage[]): void {
  const under = (key: StageKey) => stages.find((stage) => stage.key === key);

  for (const event of order.events) {
    const happened = Date.parse(event.createdAt) + CLOCK_SLACK_MS;
    const latest = [...stages]
      .reverse()
      .find((stage) => stage.at !== null && Date.parse(stage.at) <= happened);
    const stage = event.kind === 'PLACED' ? stages[0] : (latest ?? stages[0]);

    stage!.updates.push({
      id: event.id,
      at: event.createdAt,
      text: event.message,
      location: null,
    });
  }

  for (const update of order.tracking.updates) {
    const stage = under(stageFor(update)) ?? stages[stages.length - 1]!;

    stage.updates.push({
      id: update.id,
      at: update.occurredAt,
      text: update.description,
      location: update.location,
    });
  }

  for (const stage of stages) {
    stage.updates.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }
}

function stageFor(update: TrackingUpdate): StageKey {
  switch (update.status) {
    case 'OUT_FOR_DELIVERY':
    case 'FAILED':
      return JOURNEY[OUT]!.key;
    case 'DELIVERED':
      return 'delivered';
    case 'RTO':
      return 'returned';
    default:
      return JOURNEY[SHIPPED]!.key;
  }
}

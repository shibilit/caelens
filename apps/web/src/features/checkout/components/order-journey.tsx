import { House, Package, ReceiptText, Truck } from 'lucide-react';

import { cn } from '@/lib/utils';

// Class names are written out in full: Tailwind only finds ones it can read.
const STAGES = [
  { label: 'Ordered', Icon: ReceiptText, animation: '' },
  { label: 'Packed', Icon: Package, animation: 'animate-[journey-2_8s_ease-in-out_infinite]' },
  { label: 'Shipped', Icon: Truck, animation: 'animate-[journey-3_8s_ease-in-out_infinite]' },
  { label: 'Delivered', Icon: House, animation: 'animate-[journey-4_8s_ease-in-out_infinite]' },
];

/**
 * The stages every order goes through, with a line that travels along them.
 *
 * It explains the journey and says nothing about any particular order. Each
 * stage is drawn as reached unless an animation says otherwise, so anyone who
 * has asked for less motion sees the whole journey, still.
 */
export function OrderJourney() {
  return (
    <section aria-labelledby="journey-heading" className="border-caelens-line border-t pt-10">
      <h2 id="journey-heading" className="eyebrow text-caelens-muted text-center">
        How your order reaches you
      </h2>

      <div className="relative mt-8">
        {/* From the middle of the first stage to the middle of the last. */}
        <span aria-hidden className="bg-caelens-line absolute inset-x-[12.5%] top-6 h-px" />
        <span
          aria-hidden
          className="bg-caelens-ink absolute inset-x-[12.5%] top-6 h-px origin-left animate-[journey-line_8s_ease-in-out_infinite]"
        />

        <ol className="relative grid grid-cols-4">
          {STAGES.map(({ label, Icon, animation }) => (
            <li key={label} className="flex flex-col items-center gap-3">
              <span
                className={cn(
                  'bg-caelens-ink border-caelens-ink text-caelens-light flex size-12 items-center justify-center rounded-full border',
                  animation,
                )}
              >
                <Icon className="size-5" strokeWidth={1.2} aria-hidden />
              </span>
              <span className="eyebrow !text-[10px]">{label}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

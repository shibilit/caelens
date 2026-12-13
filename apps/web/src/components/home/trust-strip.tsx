import { RotateCcw, ShieldCheck, Truck } from 'lucide-react';

const TRUST_POINTS = [
  { icon: Truck, label: 'Fast Delivery' },
  { icon: RotateCcw, label: 'Easy Returns' },
  { icon: ShieldCheck, label: 'Secure Payment' },
];

export function TrustStrip() {
  return (
    <ul className="border-caelens-line flex flex-wrap items-center justify-center gap-x-10 gap-y-3 border-t px-5 py-6">
      {TRUST_POINTS.map(({ icon: Icon, label }) => (
        <li key={label} className="eyebrow text-caelens-ink flex items-center gap-2.5">
          <Icon className="size-4" strokeWidth={1.2} aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}

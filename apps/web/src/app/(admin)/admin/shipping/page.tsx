import type { Metadata } from 'next';

import { ShippingZones } from '@/features/admin-orders/components/shipping-zones';
import { getShippingZones } from '@/features/admin-orders/server';

export const metadata: Metadata = { title: 'Delivery zones' };
export const dynamic = 'force-dynamic';

export default async function AdminShippingPage() {
  const zones = await getShippingZones();

  return (
    <div className="max-w-4xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Delivery zones</h1>
        <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
          What delivery costs, how long it takes and whether cash on delivery is offered — by PIN
          code. A PIN code matches the zone with the longest matching prefix, so a city zone beats a
          state one. The zone marked &ldquo;everywhere else&rdquo; catches the rest.
        </p>
        <p className="text-caelens-cream/40 mt-3 max-w-2xl text-xs">
          The seeded rates are placeholders. Confirm them against the courier agreement before
          taking real orders.
        </p>
      </div>

      <ShippingZones zones={zones} />
    </div>
  );
}

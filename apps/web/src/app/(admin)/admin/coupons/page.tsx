import type { Metadata } from 'next';

import { CouponsManager } from '@/features/admin-coupons/components/coupons-manager';
import { getAdminCoupons } from '@/features/admin-coupons/server';

export const metadata: Metadata = { title: 'Coupons' };
export const dynamic = 'force-dynamic';

export default async function AdminCouponsPage() {
  const coupons = await getAdminCoupons();

  return (
    <div className="max-w-4xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Coupons</h1>
        <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
          Codes a customer types in the bag or at checkout. The server works out every discount
          against catalogue prices, and checks the limits again as the order is placed, so two
          customers racing for the last use cannot both get it.
        </p>
        <p className="text-caelens-cream/40 mt-3 max-w-2xl text-xs">
          A use counts once the order is placed. A cancelled order gives it back, and so does an
          online payment abandoned for more than 30 minutes.
        </p>
      </div>

      <CouponsManager coupons={coupons} />
    </div>
  );
}

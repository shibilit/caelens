import type { Metadata } from 'next';

import { PayablesBoard } from '@/features/fulfilment/components/payables-board';
import { getPayableSummary, getPayables, getSettlements } from '@/features/fulfilment/server';

export const metadata: Metadata = { title: 'Supplier payables' };
export const dynamic = 'force-dynamic';

export default async function AdminPayablesPage() {
  const [payables, summary, settlements] = await Promise.all([
    getPayables({}),
    getPayableSummary(),
    getSettlements(),
  ]);

  return (
    <div className="max-w-5xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Supplier payables</h1>
        <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
          What CAELENS owes, and when it may be paid. A payable becomes payable when the parcel is
          delivered — not when the customer pays us. Tick the eligible ones and record the transfer
          that covers them.
        </p>
      </div>

      <PayablesBoard payables={payables} summary={summary} settlements={settlements} />
    </div>
  );
}

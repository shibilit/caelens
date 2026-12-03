import type { Metadata } from 'next';

import { ReturnsBoard } from '@/features/fulfilment/components/returns-board';
import { getReturns } from '@/features/fulfilment/server';

export const metadata: Metadata = { title: 'Returns' };
export const dynamic = 'force-dynamic';

export default async function AdminReturnsPage() {
  const returns = await getReturns();

  return (
    <div className="max-w-4xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Returns</h1>
        <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
          Agree the return, wait for it to arrive, record what state each item came back in, then
          close it. Only items marked good go back into stock, and the refund goes out last — after
          somebody has seen what actually arrived.
        </p>
      </div>

      <ReturnsBoard returns={returns} />
    </div>
  );
}

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { apiGetAsUser } from '@/features/auth/session';
import type { HeroAsset } from '@/features/homepage/types';

export const dynamic = 'force-dynamic';

export default async function AdminOverviewPage() {
  const assets = (await apiGetAsUser<HeroAsset[]>('/admin/homepage/assets')) ?? [];
  const activeGarment = assets.find((a) => a.kind === 'GARMENT' && a.isActive);
  const activeBackdrop = assets.find((a) => a.kind === 'BACKDROP' && a.isActive);

  return (
    <div className="max-w-4xl">
      <h1 className="text-3xl font-semibold text-white">Overview</h1>
      <p className="text-caelens-cream/55 mt-2 text-sm">
        Orders, products and suppliers arrive with their milestones. What is live today:
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <article className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6">
          <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Hero</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-caelens-cream/50">Garment</dt>
              <dd className="truncate text-white">
                {activeGarment ? activeGarment.name : 'Bundled image'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-caelens-cream/50">Backdrop</dt>
              <dd className="truncate text-white">
                {activeBackdrop ? activeBackdrop.name : 'Bundled image'}
              </dd>
            </div>
          </dl>
          <p className="text-caelens-cream/50 mt-3 text-sm">{assets.length} in the library</p>
          <Link
            href="/admin/homepage"
            className="text-caelens-gold group mt-5 inline-flex items-center gap-2 text-sm hover:underline"
          >
            Manage
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </article>

        <article className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6">
          <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Next milestones</h2>
          <ul className="text-caelens-cream/60 mt-4 space-y-2 text-sm">
            <li>M3 — products and inventory</li>
            <li>M4 — 3D hero scene</li>
            <li>M5 — campaign scheduling and rotation</li>
          </ul>
        </article>
      </div>
    </div>
  );
}

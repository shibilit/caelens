import type { Metadata } from 'next';

import { BackdropManager } from '@/features/homepage/components/backdrop-manager';
import type { HeroBackdropSummary } from '@/features/homepage/types';
import { apiGetAsUser } from '@/features/auth/session';

export const metadata: Metadata = { title: 'Homepage' };
export const dynamic = 'force-dynamic';

export default async function AdminHomepagePage() {
  const backdrops = (await apiGetAsUser<HeroBackdropSummary[]>('/admin/homepage/backdrops')) ?? [];

  return (
    <div className="max-w-6xl">
      <h1 className="text-3xl font-semibold text-white">Homepage</h1>
      <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
        The photograph behind the hero. Upload one, set how it is framed and how strongly the left
        side is darkened for the headline, then make it live. Campaign scheduling and the 3D garment
        arrive in later milestones.
      </p>

      <div className="mt-10">
        <BackdropManager backdrops={backdrops} />
      </div>
    </div>
  );
}

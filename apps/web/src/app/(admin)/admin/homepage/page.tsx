import type { Metadata } from 'next';

import { apiGetAsUser } from '@/features/auth/session';
import { HeroAssetManager } from '@/features/homepage/components/hero-asset-manager';
import type { HeroAsset } from '@/features/homepage/types';

export const metadata: Metadata = { title: 'Homepage' };
export const dynamic = 'force-dynamic';

export default async function AdminHomepagePage() {
  const assets = (await apiGetAsUser<HeroAsset[]>('/admin/homepage/assets')) ?? [];

  return (
    <div className="max-w-6xl space-y-16">
      <div>
        <h1 className="text-3xl font-semibold text-white">Homepage</h1>
        <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
          The two images the hero is built from. Upload as many as you like and switch between them
          whenever you want. Campaign scheduling and the 3D garment arrive in later milestones.
        </p>
      </div>

      <HeroAssetManager
        kind="GARMENT"
        title="Garment"
        description="The piece that floats at the centre. A transparent cutout sits on the backdrop cleanly; if your artwork already includes the gold rings, leave 'draw the rings' switched off."
        assets={assets.filter((asset) => asset.kind === 'GARMENT')}
      />

      <HeroAssetManager
        kind="BACKDROP"
        title="Backdrop"
        description="The photograph behind the hero. The focal point decides what stays in frame as the window changes shape; the scrim darkens the left so the headline stays readable."
        assets={assets.filter((asset) => asset.kind === 'BACKDROP')}
      />
    </div>
  );
}

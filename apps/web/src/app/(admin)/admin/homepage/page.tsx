import type { Metadata } from 'next';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';

import { getAdminProducts } from '@/features/admin-catalogue/server';
import { apiGetAsUser } from '@/features/auth/session';
import {
  getActiveOverride,
  getAdminCampaigns,
  getRotationHistory,
  getRotationSettings,
  getSceneThemes,
} from '@/features/homepage/campaign-admin';
import { CampaignManager } from '@/features/homepage/components/campaign-manager';
import { HeroAssetManager } from '@/features/homepage/components/hero-asset-manager';
import { RotationHistory } from '@/features/homepage/components/rotation-history';
import { RotationPanel } from '@/features/homepage/components/rotation-panel';
import type { HeroAsset } from '@/features/homepage/types';

export const metadata: Metadata = { title: 'Homepage' };
export const dynamic = 'force-dynamic';

export default async function AdminHomepagePage() {
  const [assets, campaigns, override, rotation, history, themes, products] = await Promise.all([
    apiGetAsUser<HeroAsset[]>('/admin/homepage/assets'),
    getAdminCampaigns(),
    getActiveOverride(),
    getRotationSettings(),
    getRotationHistory(),
    getSceneThemes(),
    // 60 is the API's page limit. A shop with more than that many products
    // will want a searchable picker here; it is not worth building one for a
    // catalogue this size.
    getAdminProducts({ pageSize: 60 }),
  ]);

  const heroAssets = assets ?? [];
  const garments = heroAssets.filter((asset) => asset.kind === 'GARMENT');
  const backdrops = heroAssets.filter((asset) => asset.kind === 'BACKDROP');

  return (
    <div className="max-w-6xl space-y-16">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-white">Homepage</h1>
          <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
            Everything the hero shows, and when. Images live at the bottom; campaigns combine them
            with the words beside them and are what the storefront actually renders.
          </p>
        </div>

        <Link
          href="/"
          target="_blank"
          rel="noreferrer"
          className="text-caelens-cream/60 flex items-center gap-2 text-sm transition-colors hover:text-white"
        >
          Open the storefront
          <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </div>

      <CampaignManager
        campaigns={campaigns}
        garments={garments}
        backdrops={backdrops}
        themes={themes}
        products={products.items.map((product) => ({
          id: product.id,
          name: product.name,
          slug: product.slug,
        }))}
        override={override}
      />

      <RotationPanel settings={rotation} />

      <RotationHistory rows={history} />

      <div className="space-y-16 border-t border-white/8 pt-16">
        <div>
          <h2 className="text-xl font-semibold text-white">Images</h2>
          <p className="text-caelens-cream/55 mt-1 max-w-2xl text-sm">
            The library campaigns are built from. Whichever garment and backdrop are marked live are
            also what the storefront falls back to when no campaign applies.
          </p>
        </div>

        <HeroAssetManager
          kind="GARMENT"
          title="Garments"
          description="The piece that floats at the centre. A transparent cutout sits on the backdrop cleanly; if your artwork already includes the gold rings, leave 'draw the rings' switched off. Attach a GLB model to one and the 3D hero renders the model instead."
          assets={garments}
        />

        <HeroAssetManager
          kind="BACKDROP"
          title="Backdrops"
          description="The photograph behind the hero. The focal point decides what stays in frame as the window changes shape; the scrim darkens the left so the headline stays readable."
          assets={backdrops}
        />
      </div>
    </div>
  );
}

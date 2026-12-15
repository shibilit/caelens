import type { Metadata } from 'next';

import { BannerManager } from '@/features/admin-banner/components/banner-manager';
import { getAdminBanner } from '@/features/admin-banner/server';

export const metadata: Metadata = { title: 'Banner photos' };
export const dynamic = 'force-dynamic';

export default async function AdminBannerPage() {
  const panels = await getAdminBanner();

  return (
    <div className="max-w-5xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Banner photos</h1>
        <p className="text-caelens-muted mt-2 max-w-2xl text-sm">
          The big pictures at the top of the home page. Upload up to three, left to right. With none
          uploaded the shop plays its fashion film instead; delete them all to go back to it.
        </p>
        <p className="text-caelens-muted mt-3 max-w-2xl text-xs">
          Tall photographs work best, with the person near the middle. Keep each under about 500 KB
          so the page stays quick. A change reaches visitors within about a minute.
        </p>
      </div>

      <BannerManager panels={panels} />
    </div>
  );
}

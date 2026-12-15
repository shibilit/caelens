import type { Metadata } from 'next';

import { AnnouncementsManager } from '@/features/admin-announcements/components/announcements-manager';
import { getAdminAnnouncements } from '@/features/admin-announcements/server';

export const metadata: Metadata = { title: 'Announcement bar' };
export const dynamic = 'force-dynamic';

export default async function AdminAnnouncementsPage() {
  const announcements = await getAdminAnnouncements();

  return (
    <div className="max-w-4xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Announcement bar</h1>
        <p className="text-caelens-muted mt-2 max-w-2xl text-sm">
          The black line above the shop&rsquo;s menu: an offer, a delivery notice, anything short.
          You can set several up ahead of time with their own dates. Only one shows at a time, the
          newest that is switched on and inside its dates.
        </p>
        <p className="text-caelens-muted mt-3 max-w-2xl text-xs">
          With none showing, the shop uses the coupon chosen for the homepage, and after that
          &ldquo;Returns within 7 days of delivery&rdquo;. A change reaches visitors within about a
          minute.
        </p>
      </div>

      <AnnouncementsManager announcements={announcements} />
    </div>
  );
}

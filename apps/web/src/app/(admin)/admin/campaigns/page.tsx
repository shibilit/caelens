import type { Metadata } from 'next';

import { Alert } from '@/components/ui/alert';
import { CampaignsManager } from '@/features/admin-campaigns/components/campaigns-manager';
import type { CampaignList } from '@/features/admin-campaigns/types';
import { apiGetAsUser, getSessionUser } from '@/features/auth/session';

export const metadata: Metadata = { title: 'Campaigns' };
export const dynamic = 'force-dynamic';

export default async function AdminCampaignsPage() {
  const [campaigns, user] = await Promise.all([
    apiGetAsUser<CampaignList>('/admin/newsletter/campaigns'),
    getSessionUser(),
  ]);

  return (
    <div className="max-w-5xl space-y-10">
      <div>
        <h1 className="text-3xl font-semibold text-white">Campaigns</h1>
        <p className="text-caelens-cream/55 mt-2 max-w-2xl text-sm">
          Newsletters to people who confirmed their subscription. Every message carries the
          reader&rsquo;s own unsubscribe link.
          {campaigns && ` Subscribed now: ${campaigns.subscriberCount}.`}
        </p>
      </div>

      {!campaigns ? (
        <Alert tone="error">The campaigns could not be loaded. Refresh to try again.</Alert>
      ) : (
        <CampaignsManager campaigns={campaigns} canSend={user?.role === 'ADMIN'} />
      )}
    </div>
  );
}

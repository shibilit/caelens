import type { Metadata } from 'next';

import { SessionsPanel } from '@/features/admin-security/components/sessions-panel';

export const metadata: Metadata = { title: 'Security' };
export const dynamic = 'force-dynamic';

export default function SecurityPage() {
  return (
    <div className="max-w-2xl space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl">Security</h1>
        <p className="text-caelens-muted text-sm">
          Where you are signed in. The newest are at the top.
        </p>
      </div>

      <SessionsPanel />
    </div>
  );
}

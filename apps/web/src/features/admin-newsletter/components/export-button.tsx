'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { fetchWithReauth } from '@/features/auth/reauth';
import { apiBase } from '@/lib/env';

/** Downloads the confirmed subscribers as a CSV. The API checks who is asking. */
export function ExportSubscribers({ disabled }: { disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetchWithReauth(
        `${apiBase().replace(/\/$/, '')}/admin/newsletter/subscribers/export`,
        { credentials: 'include' },
      );
      if (!response.ok) throw new Error(`The export failed (status ${response.status}).`);

      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'caelens-newsletter-subscribers.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The export failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="error">{error}</Alert>}
      <Button variant="outline" disabled={disabled || busy} onClick={() => void download()}>
        {busy ? (
          <Spinner className="size-3.5" label="Exporting" />
        ) : (
          <Download className="size-4" />
        )}
        Export confirmed (CSV)
      </Button>
    </div>
  );
}

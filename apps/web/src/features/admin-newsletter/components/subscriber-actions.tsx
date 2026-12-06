'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';

/**
 * Erases one subscriber, for someone who asks to be forgotten. Two steps,
 * because it cannot be undone: they would have to sign up and confirm again.
 */
export function EraseSubscriber({ id, email }: { id: string; email: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function erase() {
    setBusy(true);
    setError(null);
    try {
      await adminFetch(`/admin/newsletter/subscribers/${id}`, { method: 'DELETE' });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not erase this subscriber.');
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Erase ${email}`}
        title="Erase"
        onClick={() => setAsking(true)}
      >
        <Trash2 className="size-3.5" aria-hidden />
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {error && <Alert tone="error">{error}</Alert>}
      <span className="text-caelens-cream/55 text-xs">Erase for good?</span>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void erase()}>
        {busy && <Spinner className="size-3.5" label="Erasing" />}
        Erase
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(false)}>
        Keep
      </Button>
    </div>
  );
}

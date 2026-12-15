'use client';

import { useRouter } from 'next/navigation';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import { BANNER_PLACES, type BannerPanel } from '@/features/admin-banner/types';
import { publicApiUrl } from '@/lib/env';
import { cn } from '@/lib/utils';

/** Bigger than this is slow to load, even though the server would take it. */
const ADVISED_BYTES = 500 * 1024;

/**
 * The three photographs of the home page banner, side by side as they appear.
 *
 * Each place takes one photograph. Choosing a new file replaces the old one,
 * and the old file is deleted from storage by the server.
 */
export function BannerManager({ panels }: { panels: BannerPanel[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const byPosition = new Map(panels.map((panel) => [panel.position, panel]));

  async function run(position: number, action: () => Promise<void>, message: string) {
    setBusy(position);
    setError(null);
    setNotice(null);

    try {
      await action();
      setNotice(message);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }

  async function onSave(position: number, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    const hasFile = file instanceof File && file.size > 0;

    if (!hasFile) data.delete('file');

    if (!hasFile && !byPosition.has(position)) {
      setError('Choose a photograph to upload.');
      return;
    }

    if (hasFile && file.size > ADVISED_BYTES) {
      // Allowed, but said: a heavy photograph is the usual reason a page feels slow.
      setNotice(`That file is ${Math.round(file.size / 1024)} KB. Under 500 KB loads faster.`);
    }

    await run(
      position,
      async () => {
        // FormData, not JSON: the browser sets the multipart boundary itself.
        const response = await fetch(
          `${publicApiUrl.replace(/\/$/, '')}/admin/banner/${position}`,
          {
            method: 'PUT',
            credentials: 'include',
            body: data,
          },
        );

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { message?: string } | null;
          throw new Error(body?.message ?? `Upload failed with status ${response.status}`);
        }
      },
      hasFile ? 'Photograph saved.' : 'Description saved.',
    );

    form.reset();
  }

  return (
    <div className="space-y-6">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <ul className="grid gap-4 md:grid-cols-3">
        {BANNER_PLACES.map(({ position, label }) => {
          const panel = byPosition.get(position);

          return (
            <li
              key={position}
              className="bg-caelens-surface/40 border-caelens-line space-y-4 rounded-2xl border p-4"
            >
              <p className="text-caelens-gold text-xs tracking-[0.2em] uppercase">{label}</p>

              <div className="bg-caelens-bg border-caelens-line relative aspect-[3/4] overflow-hidden border">
                {panel ? (
                  // A plain img: an admin preview of an uploaded file.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={panel.imageUrl}
                    alt={panel.altText || `${label} banner photograph`}
                    className="size-full object-cover"
                  />
                ) : (
                  <p className="text-caelens-muted flex size-full items-center justify-center px-4 text-center text-xs">
                    Empty
                  </p>
                )}
              </div>

              <form onSubmit={(event) => void onSave(position, event)} className="space-y-3">
                <Field label="Photograph" hint="JPEG, PNG, WebP or AVIF.">
                  {({ inputId, describedBy }) => (
                    <input
                      id={inputId}
                      name="file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      aria-describedby={describedBy}
                      className="text-caelens-muted file:bg-caelens-cream file:text-caelens-bg w-full text-xs file:mr-3 file:border-0 file:px-3 file:py-2 file:text-xs file:font-medium"
                    />
                  )}
                </Field>

                <Field label="What it shows" hint="For people using a screen reader.">
                  {({ inputId, describedBy }) => (
                    <Input
                      id={inputId}
                      name="altText"
                      aria-describedby={describedBy}
                      maxLength={300}
                      defaultValue={panel?.altText ?? ''}
                      key={panel?.altText ?? 'empty'}
                      placeholder="A man in a white linen shirt"
                    />
                  )}
                </Field>

                <div className="flex items-center gap-2">
                  <Button type="submit" size="sm" disabled={busy !== null}>
                    {busy === position ? <Spinner /> : <ImagePlus className="size-4" aria-hidden />}
                    {panel ? 'Save' : 'Upload'}
                  </Button>

                  {panel && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove the ${label.toLowerCase()} photograph`}
                      disabled={busy !== null}
                      onClick={() =>
                        void run(
                          position,
                          () => adminFetch(`/admin/banner/${position}`, { method: 'DELETE' }),
                          'Photograph removed.',
                        )
                      }
                    >
                      <Trash2 className={cn('size-4')} aria-hidden />
                    </Button>
                  )}
                </div>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

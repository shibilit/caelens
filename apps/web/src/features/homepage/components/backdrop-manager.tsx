'use client';

import { useRouter } from 'next/navigation';
import { Check, Trash2, Upload } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import type { HeroBackdropSummary } from '@/features/homepage/types';
import { publicApiUrl } from '@/lib/env';
import { cn } from '@/lib/utils';

const api = (path: string) => `${publicApiUrl.replace(/\/$/, '')}${path}`;

async function callApi(path: string, init: RequestInit): Promise<void> {
  const response = await fetch(api(path), { credentials: 'include', ...init });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Request failed with status ${response.status}`);
  }
}

export function BackdropManager({ backdrops }: { backdrops: HeroBackdropSummary[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(action: () => Promise<void>, successMessage: string) {
    setError(null);
    setNotice(null);

    try {
      await action();
      setNotice(successMessage);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  async function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setError('Choose an image to upload.');
      return;
    }

    setUploading(true);
    await run(
      // FormData, not JSON: the browser sets the multipart boundary itself.
      () => callApi('/admin/homepage/backdrops', { method: 'POST', body: data }),
      'Backdrop uploaded. Activate it to put it live.',
    );
    setUploading(false);
    form.reset();
  }

  return (
    <div className="space-y-8">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <section className="bg-caelens-surface/50 rounded-2xl border border-white/10 p-6">
        <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Upload a backdrop</h2>

        <form onSubmit={onUpload} className="mt-5 grid gap-5 sm:grid-cols-2">
          <Field label="Name">
            {({ inputId }) => (
              <Input
                id={inputId}
                name="name"
                required
                maxLength={160}
                placeholder="Boutique at golden hour"
              />
            )}
          </Field>

          <Field label="Alt text" hint="Leave empty if the image is purely decorative.">
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                name="altText"
                maxLength={300}
                aria-describedby={describedBy}
                placeholder=""
              />
            )}
          </Field>

          <Field label="Focal point" hint='CSS object-position, e.g. "50% 50%" or "70% 40%".'>
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                name="focalPoint"
                defaultValue="50% 50%"
                aria-describedby={describedBy}
              />
            )}
          </Field>

          <Field label="Scrim strength" hint="0-100. How much the left side is darkened.">
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                name="scrimStrength"
                type="number"
                min={0}
                max={100}
                defaultValue={70}
                aria-describedby={describedBy}
              />
            )}
          </Field>

          <Field label="Image" hint="JPEG, PNG, WebP or AVIF. Landscape, at least 1600px wide.">
            {({ inputId, describedBy }) => (
              <input
                id={inputId}
                name="file"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                required
                aria-describedby={describedBy}
                className="text-caelens-cream/70 file:rounded-pill file:bg-caelens-cream file:text-caelens-ink w-full text-sm file:mr-4 file:border-0 file:px-4 file:py-2 file:text-sm file:font-medium"
              />
            )}
          </Field>

          <div className="flex items-end">
            <Button type="submit" disabled={uploading} className="w-full sm:w-auto">
              {uploading ? (
                <Spinner className="size-3.5" label="Uploading" />
              ) : (
                <Upload className="size-4" />
              )}
              Upload
            </Button>
          </div>
        </form>
      </section>

      <section>
        <h2 className="text-caelens-gold text-xs tracking-[0.2em] uppercase">Library</h2>

        {backdrops.length === 0 ? (
          <p className="text-caelens-cream/50 mt-4 text-sm">
            Nothing uploaded yet. The homepage is using the bundled photograph.
          </p>
        ) : (
          <ul className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {backdrops.map((backdrop) => (
              <li
                key={backdrop.id}
                className={cn(
                  'overflow-hidden rounded-2xl border bg-black/20',
                  backdrop.isActive ? 'border-caelens-gold/70' : 'border-white/10',
                )}
              >
                <div className="relative aspect-video">
                  {/* A plain img: these are admin previews of arbitrary
                      uploaded URLs, not optimised storefront imagery. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={backdrop.imageUrl}
                    alt={backdrop.altText || `Preview of ${backdrop.name}`}
                    className="size-full object-cover"
                    style={{ objectPosition: backdrop.focalPoint }}
                  />
                  {backdrop.isActive && (
                    <span className="rounded-pill bg-caelens-gold text-caelens-ink absolute top-3 left-3 flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold">
                      <Check className="size-3" aria-hidden />
                      Live
                    </span>
                  )}
                </div>

                <div className="space-y-3 p-4">
                  <div>
                    <p className="truncate text-sm text-white">{backdrop.name}</p>
                    <p className="text-caelens-cream/45 text-xs">
                      {backdrop.width && backdrop.height
                        ? `${backdrop.width}x${backdrop.height}`
                        : 'Unknown size'}
                      {backdrop.byteSize ? ` · ${(backdrop.byteSize / 1024).toFixed(0)} KB` : ''}
                      {` · scrim ${backdrop.scrimStrength}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant={backdrop.isActive ? 'outline' : 'primary'}
                      disabled={backdrop.isActive || busyId === backdrop.id}
                      onClick={async () => {
                        setBusyId(backdrop.id);
                        await run(
                          () =>
                            callApi(`/admin/homepage/backdrops/${backdrop.id}/activate`, {
                              method: 'POST',
                            }),
                          `"${backdrop.name}" is now live on the homepage.`,
                        );
                        setBusyId(null);
                      }}
                    >
                      {backdrop.isActive ? 'Live' : 'Make live'}
                    </Button>

                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={backdrop.isActive || busyId === backdrop.id}
                      aria-label={`Delete ${backdrop.name}`}
                      onClick={async () => {
                        if (!window.confirm(`Delete "${backdrop.name}"? This cannot be undone.`)) {
                          return;
                        }
                        setBusyId(backdrop.id);
                        await run(
                          () =>
                            callApi(`/admin/homepage/backdrops/${backdrop.id}`, {
                              method: 'DELETE',
                            }),
                          `"${backdrop.name}" deleted.`,
                        );
                        setBusyId(null);
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

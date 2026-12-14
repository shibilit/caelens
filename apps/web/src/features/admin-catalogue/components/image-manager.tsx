'use client';

import { useRouter } from 'next/navigation';
import { Star, Trash2, Upload } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import type { AdminProductImage } from '@/features/admin-catalogue/types';
import { publicApiUrl } from '@/lib/env';
import { cn } from '@/lib/utils';

export function ImageManager({
  productId,
  images,
  colors,
}: {
  productId: string;
  images: AdminProductImage[];
  /** The colours this product comes in. */
  colors: Array<{ id: string; name: string; slug: string }>;
}) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(action: () => Promise<void>, message: string) {
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(message);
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

    // An empty choice means no colour, which the API takes as the field left out.
    if (!data.get('colorId')) data.delete('colorId');

    setUploading(true);
    await run(async () => {
      // FormData, not JSON: the browser sets the multipart boundary itself.
      const response = await fetch(
        `${publicApiUrl.replace(/\/$/, '')}/admin/catalogue/products/${productId}/images`,
        { method: 'POST', credentials: 'include', body: data },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? `Upload failed with status ${response.status}`);
      }
    }, 'Image uploaded.');
    setUploading(false);
    form.reset();
  }

  return (
    <section className="space-y-5">
      <header>
        <h2 className="text-lg font-semibold text-white">Photography</h2>
        <p className="text-caelens-muted mt-1 text-sm">
          The main image is the one shown on cards. Give a photograph a colour and it shows when
          that colour is chosen. Without any, the shop says “Photo coming soon”.
        </p>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <form
        onSubmit={onUpload}
        className="bg-caelens-surface/50 border-caelens-line grid gap-4 rounded-2xl border p-5 sm:grid-cols-[1fr_1fr_1fr_auto]"
      >
        <Field label="Alt text" name="altText" hint="Describe the shot for screen readers.">
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              name="altText"
              maxLength={300}
              aria-describedby={describedBy}
              placeholder="Sand overshirt, front"
            />
          )}
        </Field>

        <Field label="Colour shown" name="colorId">
          {({ inputId }) => (
            <Select id={inputId} name="colorId" defaultValue="">
              <option value="">Any colour</option>
              {colors.map((color) => (
                <option key={color.id} value={color.id}>
                  {color.name}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field label="Image" hint="JPEG, PNG, WebP or AVIF.">
          {({ inputId, describedBy }) => (
            <input
              id={inputId}
              name="file"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              required
              aria-describedby={describedBy}
              className="text-caelens-muted file:rounded-pill file:bg-caelens-cream file:text-caelens-bg w-full text-sm file:mr-4 file:border-0 file:px-4 file:py-2 file:text-sm file:font-medium"
            />
          )}
        </Field>

        <div className="flex items-end">
          <Button type="submit" disabled={uploading}>
            {uploading ? (
              <Spinner className="size-3.5" label="Uploading" />
            ) : (
              <Upload className="size-4" />
            )}
            Upload
          </Button>
        </div>
      </form>

      {images.length === 0 ? (
        <p className="text-caelens-muted text-sm">No photographs yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {images.map((image) => (
            <li
              key={image.id}
              className={cn(
                'overflow-hidden rounded-xl border bg-black/20',
                image.isPrimary ? 'border-caelens-gold/70' : 'border-caelens-line',
              )}
            >
              <div className="relative aspect-[3/4]">
                {/* A plain img: an admin preview of an arbitrary uploaded URL,
                    not optimised storefront imagery. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.url}
                  alt={image.altText || 'Product photograph'}
                  className="size-full object-cover"
                />
                {image.isPrimary && (
                  <span className="rounded-pill bg-caelens-gold text-caelens-bg absolute top-2 left-2 px-2 py-0.5 text-[10px] font-semibold">
                    Main
                  </span>
                )}
              </div>

              <select
                aria-label="Colour this photograph shows"
                value={colors.find((color) => color.slug === image.colorSlug)?.id ?? ''}
                disabled={busy === image.id}
                onChange={async (event) => {
                  const colorId = event.target.value || null;
                  setBusy(image.id);
                  await run(
                    () =>
                      adminFetch(`/admin/catalogue/images/${image.id}`, {
                        method: 'PATCH',
                        json: { colorId },
                      }),
                    'Photograph colour saved.',
                  );
                  setBusy(null);
                }}
                className="border-caelens-line w-full border-t bg-transparent px-2 py-2 text-xs"
              >
                <option value="">Any colour</option>
                {colors.map((color) => (
                  <option key={color.id} value={color.id}>
                    {color.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between gap-1 p-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={image.isPrimary || busy === image.id}
                  aria-label={`Make this the main image`}
                  onClick={async () => {
                    setBusy(image.id);
                    await run(
                      () =>
                        adminFetch(`/admin/catalogue/images/${image.id}`, {
                          method: 'PATCH',
                          json: { isPrimary: true },
                        }),
                      'Main image updated.',
                    );
                    setBusy(null);
                  }}
                >
                  <Star className={cn('size-4', image.isPrimary && 'fill-current')} />
                </Button>

                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === image.id}
                  aria-label="Delete this image"
                  onClick={async () => {
                    if (!window.confirm('Delete this image? This cannot be undone.')) return;

                    setBusy(image.id);
                    await run(
                      () => adminFetch(`/admin/catalogue/images/${image.id}`, { method: 'DELETE' }),
                      'Image deleted.',
                    );
                    setBusy(null);
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

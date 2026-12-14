'use client';

import { useRouter } from 'next/navigation';
import { Check, Trash2, Upload } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import type { HeroAsset, HeroAssetKind } from '@/features/homepage/types';
import { publicApiUrl } from '@/lib/env';
import { cn } from '@/lib/utils';

async function callApi(path: string, init: RequestInit): Promise<void> {
  const response = await fetch(`${publicApiUrl.replace(/\/$/, '')}${path}`, {
    credentials: 'include',
    ...init,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Request failed with status ${response.status}`);
  }
}

interface Props {
  kind: HeroAssetKind;
  title: string;
  description: string;
  assets: HeroAsset[];
}

export function HeroAssetManager({ kind, title, description, assets }: Props) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isGarment = kind === 'GARMENT';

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
    data.set('kind', kind);

    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setError('Choose an image to upload.');
      return;
    }

    // An unchecked checkbox sends nothing, which the API would read as
    // "unset" rather than "false". Be explicit.
    if (isGarment) {
      data.set('showRings', data.get('showRings') ? 'true' : 'false');
      data.set('maskEdges', data.get('maskEdges') ? 'true' : 'false');
    }

    setUploading(true);
    await run(
      // FormData, not JSON: the browser sets the multipart boundary itself.
      () => callApi('/admin/homepage/assets', { method: 'POST', body: data }),
      'Uploaded. Make it live when you are ready.',
    );
    setUploading(false);
    form.reset();
  }

  return (
    <section className="space-y-6">
      <header>
        <h2 className="text-xl font-semibold text-white">{title}</h2>
        <p className="text-caelens-muted mt-1 max-w-2xl text-sm">{description}</p>
      </header>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <form
        onSubmit={onUpload}
        className="bg-caelens-surface/50 border-caelens-line grid gap-5 rounded-2xl border p-6 sm:grid-cols-2"
      >
        <Field label="Name" name="name">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="name"
              required
              maxLength={160}
              placeholder={isGarment ? 'Sand overshirt' : 'Boutique at golden hour'}
            />
          )}
        </Field>

        <Field
          label="Alt text"
          name="altText"
          hint="Leave empty if the image is purely decorative."
        >
          {({ inputId, describedBy }) => (
            <Input id={inputId} name="altText" maxLength={300} aria-describedby={describedBy} />
          )}
        </Field>

        {isGarment ? (
          <>
            <Field label="Size" name="scalePercent" hint="40-200%. Relative to the garment slot.">
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  name="scalePercent"
                  type="number"
                  min={40}
                  max={200}
                  defaultValue={100}
                  aria-describedby={describedBy}
                />
              )}
            </Field>

            <Field
              label="Vertical nudge"
              name="offsetYPercent"
              hint="-40 to 40%. Negative moves it up."
            >
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  name="offsetYPercent"
                  type="number"
                  min={-40}
                  max={40}
                  defaultValue={0}
                  aria-describedby={describedBy}
                />
              )}
            </Field>

            <fieldset className="space-y-3 sm:col-span-2">
              <legend className="text-caelens-muted text-xs tracking-wide">Rendering</legend>

              <label className="text-caelens-muted flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  name="showRings"
                  className="accent-caelens-gold mt-0.5 size-4"
                />
                <span>
                  Draw the halo and orbit rings
                  <span className="text-caelens-muted block text-xs">
                    Leave off when the artwork already contains them.
                  </span>
                </span>
              </label>

              <label className="text-caelens-muted flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  name="maskEdges"
                  className="accent-caelens-gold mt-0.5 size-4"
                />
                <span>
                  Soften the edges
                  <span className="text-caelens-muted block text-xs">
                    For a photo on a solid backdrop rather than a transparent cutout.
                  </span>
                </span>
              </label>
            </fieldset>
          </>
        ) : (
          <>
            <Field
              label="Focal point"
              name="focalPoint"
              hint='CSS object-position, e.g. "50% 50%" or "70% 40%".'
            >
              {({ inputId, describedBy }) => (
                <Input
                  id={inputId}
                  name="focalPoint"
                  defaultValue="50% 50%"
                  aria-describedby={describedBy}
                />
              )}
            </Field>

            <Field
              label="Scrim strength"
              name="scrimStrength"
              hint="0-100. How much the left side is darkened."
            >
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
          </>
        )}

        <Field
          label="Image"
          hint={
            isGarment
              ? 'A transparent PNG or WebP cutout works best. Roughly square.'
              : 'JPEG, PNG, WebP or AVIF. Landscape, at least 1600px wide.'
          }
        >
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

      {assets.length === 0 ? (
        <p className="text-caelens-muted text-sm">
          Nothing uploaded yet. The homepage is using the bundled image.
        </p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {assets.map((asset) => (
            <li
              key={asset.id}
              className={cn(
                'overflow-hidden rounded-2xl border',
                asset.isActive ? 'border-caelens-gold/70' : 'border-caelens-line',
                // A checkerboard shows whether a garment is really a cutout.
                isGarment ? 'bg-[#2a2622]' : 'bg-black/20',
              )}
            >
              <div className="relative aspect-video">
                {/* A plain img: these are admin previews of arbitrary uploaded
                    URLs, not optimised storefront imagery. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={asset.imageUrl}
                  alt={asset.altText || `Preview of ${asset.name}`}
                  className={cn('size-full', isGarment ? 'object-contain p-2' : 'object-cover')}
                  style={isGarment ? undefined : { objectPosition: asset.focalPoint }}
                />
                {asset.isActive && (
                  <span className="rounded-pill bg-caelens-gold text-caelens-bg absolute top-3 left-3 flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold">
                    <Check className="size-3" aria-hidden />
                    Live
                  </span>
                )}
              </div>

              <div className="space-y-3 p-4">
                <div>
                  <p className="truncate text-sm text-white">{asset.name}</p>
                  <p className="text-caelens-muted text-xs">
                    {asset.width && asset.height
                      ? `${asset.width}x${asset.height}`
                      : 'Unknown size'}
                    {asset.byteSize ? ` · ${(asset.byteSize / 1024).toFixed(0)} KB` : ''}
                    {isGarment
                      ? ` · ${asset.scalePercent}%${asset.showRings ? ' · rings' : ''}`
                      : ` · scrim ${asset.scrimStrength}`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={asset.isActive ? 'outline' : 'primary'}
                    disabled={asset.isActive || busyId === asset.id}
                    onClick={async () => {
                      setBusyId(asset.id);
                      await run(
                        () =>
                          callApi(`/admin/homepage/assets/${asset.id}/activate`, {
                            method: 'POST',
                          }),
                        `"${asset.name}" is now live on the homepage.`,
                      );
                      setBusyId(null);
                    }}
                  >
                    {asset.isActive ? 'Live' : 'Make live'}
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={asset.isActive || busyId === asset.id}
                    aria-label={`Delete ${asset.name}`}
                    onClick={async () => {
                      if (!window.confirm(`Delete "${asset.name}"? This cannot be undone.`)) return;

                      setBusyId(asset.id);
                      await run(
                        () => callApi(`/admin/homepage/assets/${asset.id}`, { method: 'DELETE' }),
                        `"${asset.name}" deleted.`,
                      );
                      setBusyId(null);
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>

                {isGarment && (
                  <div className="border-caelens-line border-t pt-3">
                    {asset.modelUrl ? (
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-caelens-muted text-xs">
                          3D model attached
                          {asset.modelByteSize
                            ? ` · ${(asset.modelByteSize / (1024 * 1024)).toFixed(1)} MB`
                            : ''}
                        </p>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyId === asset.id}
                          onClick={async () => {
                            if (!window.confirm('Remove the 3D model from this garment?')) return;
                            setBusyId(asset.id);
                            await run(
                              () =>
                                callApi(`/admin/homepage/assets/${asset.id}/model`, {
                                  method: 'DELETE',
                                }),
                              'Model removed.',
                            );
                            setBusyId(null);
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    ) : (
                      <label className="text-caelens-muted block text-xs">
                        Add a 3D model (.glb)
                        <input
                          type="file"
                          accept=".glb,model/gltf-binary"
                          disabled={busyId === asset.id}
                          onChange={async (event) => {
                            const file = event.target.files?.[0];
                            if (!file) return;

                            const body = new FormData();
                            body.set('file', file);

                            setBusyId(asset.id);
                            await run(
                              () =>
                                callApi(`/admin/homepage/assets/${asset.id}/model`, {
                                  method: 'POST',
                                  body,
                                }),
                              'Model attached. It renders on capable devices; the image stays as the poster.',
                            );
                            setBusyId(null);
                            event.target.value = '';
                          }}
                          className="text-caelens-muted file:rounded-pill file:text-caelens-cream mt-2 w-full text-xs file:mr-3 file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

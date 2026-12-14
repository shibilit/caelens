'use client';

import { useMemo, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import type { AdminCampaign, SceneTheme } from '@/features/homepage/campaign-admin-types';
import { CampaignPreview } from '@/features/homepage/components/campaign-preview';
import type { HeroAsset } from '@/features/homepage/types';

export interface ProductOption {
  id: string;
  name: string;
  slug: string;
}

interface Draft {
  name: string;
  garmentAssetId: string;
  backdropAssetId: string;
  themeId: string;
  productId: string;
  overline: string;
  headingTop: string;
  headingBottom: string;
  subtitle: string;
  buttonText: string;
  buttonUrl: string;
  priority: string;
  rotationWeight: string;
  isEligibleForRotation: boolean;
}

function draftFrom(campaign: AdminCampaign | null, garments: HeroAsset[]): Draft {
  if (campaign) {
    return {
      name: campaign.name,
      garmentAssetId: campaign.garmentAssetId,
      backdropAssetId: campaign.backdropAssetId ?? '',
      themeId: campaign.themeId ?? '',
      productId: campaign.productId ?? '',
      overline: campaign.overline,
      headingTop: campaign.headingTop,
      headingBottom: campaign.headingBottom,
      subtitle: campaign.subtitle,
      buttonText: campaign.buttonText,
      buttonUrl: campaign.buttonUrl,
      priority: String(campaign.priority),
      rotationWeight: String(campaign.rotationWeight),
      isEligibleForRotation: campaign.isEligibleForRotation,
    };
  }

  return {
    name: '',
    // The live garment is the likeliest choice for a new campaign, so it is
    // pre-selected rather than leaving the form invalid from the start.
    garmentAssetId: (garments.find((asset) => asset.isActive) ?? garments[0])?.id ?? '',
    backdropAssetId: '',
    themeId: '',
    productId: '',
    overline: '',
    headingTop: '',
    headingBottom: '',
    subtitle: '',
    buttonText: 'Shop Now',
    buttonUrl: '/shop',
    priority: '0',
    rotationWeight: '1',
    isEligibleForRotation: true,
  };
}

/**
 * Writes one campaign.
 *
 * The preview beside it is driven by the same state as the inputs, so an
 * admin sees the hero change as they type rather than publishing to find
 * out. Only the five fields the API requires are enforced here; everything
 * else is validated server-side and the message comes back as written.
 */
export function CampaignForm({
  campaign,
  garments,
  backdrops,
  themes,
  products,
  onSaved,
  onCancel,
}: {
  campaign: AdminCampaign | null;
  garments: HeroAsset[];
  backdrops: HeroAsset[];
  themes: SceneTheme[];
  products: ProductOption[];
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(campaign, garments));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }

  const garment = garments.find((asset) => asset.id === draft.garmentAssetId) ?? null;
  const backdrop =
    backdrops.find((asset) => asset.id === draft.backdropAssetId) ??
    backdrops.find((asset) => asset.isActive) ??
    null;
  const theme = themes.find((item) => item.id === draft.themeId) ?? null;

  const preview = useMemo(
    () => ({
      overline: draft.overline,
      headingTop: draft.headingTop,
      headingBottom: draft.headingBottom,
      subtitle: draft.subtitle,
      buttonText: draft.buttonText,
      garmentUrl: garment?.imageUrl ?? null,
      garmentAlt: garment?.altText ?? '',
      garmentScalePercent: garment?.scalePercent ?? 100,
      garmentOffsetYPercent: garment?.offsetYPercent ?? 0,
      showRings: (garment?.showRings ?? false) && (theme?.ringEnabled ?? true),
      backdropUrl: backdrop?.imageUrl ?? null,
      backdropFocalPoint: backdrop?.focalPoint ?? '50% 50%',
      scrimStrength: backdrop?.scrimStrength ?? 70,
      ringColor: theme?.ringColor ?? '#dda66d',
    }),
    [draft, garment, backdrop, theme],
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!draft.name.trim()) return setError('Give the campaign a name you will recognise later.');
    if (!draft.garmentAssetId) return setError('Choose the garment the hero will show.');
    if (!draft.headingTop.trim()) return setError('The headline needs at least its first line.');

    const body = {
      name: draft.name.trim(),
      garmentAssetId: draft.garmentAssetId,
      backdropAssetId: draft.backdropAssetId || null,
      themeId: draft.themeId || null,
      productId: draft.productId || null,
      overline: draft.overline.trim(),
      headingTop: draft.headingTop.trim(),
      headingBottom: draft.headingBottom.trim(),
      subtitle: draft.subtitle.trim(),
      buttonText: draft.buttonText.trim() || 'Shop Now',
      buttonUrl: draft.buttonUrl.trim() || '/shop',
      priority: Number(draft.priority) || 0,
      rotationWeight: Number(draft.rotationWeight) || 1,
      isEligibleForRotation: draft.isEligibleForRotation,
    };

    setSaving(true);

    try {
      if (campaign) {
        await adminFetch(`/admin/homepage/campaigns/${campaign.id}`, {
          method: 'PATCH',
          json: body,
        });
        onSaved(`Saved "${body.name}".`);
      } else {
        await adminFetch('/admin/homepage/campaigns', { method: 'POST', json: body });
        onSaved(`Created "${body.name}". Publish it when you are ready.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="bg-caelens-surface/40 border-caelens-line space-y-8 rounded-2xl border p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-white">
            {campaign ? `Edit "${campaign.name}"` : 'New campaign'}
          </h3>
          <p className="text-caelens-muted mt-1 text-sm">
            {campaign
              ? 'Changes go live as soon as you save, if this campaign is the one showing.'
              : 'A new campaign starts as a draft. Nothing reaches the storefront until you publish it.'}
          </p>
        </div>

        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </header>

      <CampaignPreview input={preview} />

      {error && <Alert tone="error">{error}</Alert>}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field
            label="Internal name"
            name="name"
            hint="Only the dashboard sees this. Shoppers never do."
          >
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={draft.name}
                maxLength={160}
                onChange={(event) => set('name', event.target.value)}
                placeholder="Sand overshirt, December"
              />
            )}
          </Field>
        </div>

        <Field
          label="Garment"
          name="garmentAssetId"
          hint="The piece that floats at the centre of the hero."
        >
          {({ inputId, describedBy }) => (
            <Select
              id={inputId}
              aria-describedby={describedBy}
              value={draft.garmentAssetId}
              onChange={(event) => set('garmentAssetId', event.target.value)}
            >
              <option value="">Choose a garment…</option>
              {garments.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.name}
                  {asset.isActive ? ' · live' : ''}
                  {asset.modelUrl ? ' · 3D' : ''}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field
          label="Backdrop"
          name="backdropAssetId"
          hint="Leave as-is to use whichever backdrop is live."
        >
          {({ inputId, describedBy }) => (
            <Select
              id={inputId}
              aria-describedby={describedBy}
              value={draft.backdropAssetId}
              onChange={(event) => set('backdropAssetId', event.target.value)}
            >
              <option value="">Use the live backdrop</option>
              {backdrops.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.name}
                  {asset.isActive ? ' · live' : ''}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field
          label="Scene theme"
          name="themeId"
          hint="Ring colour, speed and how bright the scene is lit."
        >
          {({ inputId, describedBy }) => (
            <Select
              id={inputId}
              aria-describedby={describedBy}
              value={draft.themeId}
              onChange={(event) => set('themeId', event.target.value)}
            >
              <option value="">Default theme</option>
              {themes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.isDefault ? ' · default' : ''}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field
          label="Featured product"
          name="productId"
          hint="Shown on the card beside the garment."
        >
          {({ inputId, describedBy }) => (
            <Select
              id={inputId}
              aria-describedby={describedBy}
              value={draft.productId}
              onChange={(event) => set('productId', event.target.value)}
            >
              <option value="">No product</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="text-caelens-muted mb-4 text-xs tracking-wide">
          What the hero says
        </legend>

        <div className="sm:col-span-2">
          <Field label="Overline" name="overline" hint="The small spaced line above the headline.">
            {({ inputId, describedBy }) => (
              <Input
                id={inputId}
                aria-describedby={describedBy}
                value={draft.overline}
                maxLength={80}
                onChange={(event) => set('overline', event.target.value)}
                placeholder="Men's Fashion"
              />
            )}
          </Field>
        </div>

        <Field label="Headline, first line" name="headingTop">
          {({ inputId }) => (
            <Input
              id={inputId}
              value={draft.headingTop}
              maxLength={60}
              onChange={(event) => set('headingTop', event.target.value)}
              placeholder="Elevate"
            />
          )}
        </Field>

        <Field label="Headline, second line" name="headingBottom">
          {({ inputId }) => (
            <Input
              id={inputId}
              value={draft.headingBottom}
              maxLength={60}
              onChange={(event) => set('headingBottom', event.target.value)}
              placeholder="Your Style"
            />
          )}
        </Field>

        <div className="sm:col-span-2">
          <Field label="Subtitle" name="subtitle">
            {({ inputId }) => (
              <Textarea
                id={inputId}
                value={draft.subtitle}
                maxLength={240}
                onChange={(event) => set('subtitle', event.target.value)}
                placeholder="Premium everyday wear for modern men."
              />
            )}
          </Field>
        </div>

        <Field label="Button text" name="buttonText">
          {({ inputId }) => (
            <Input
              id={inputId}
              value={draft.buttonText}
              maxLength={40}
              onChange={(event) => set('buttonText', event.target.value)}
            />
          )}
        </Field>

        <Field
          label="Button link"
          name="buttonUrl"
          hint="A path on this site, such as /collections/overshirts."
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              value={draft.buttonUrl}
              maxLength={300}
              onChange={(event) => set('buttonUrl', event.target.value)}
            />
          )}
        </Field>
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="text-caelens-muted mb-4 text-xs tracking-wide">How it is chosen</legend>

        <Field
          label="Priority"
          name="priority"
          hint="Higher wins when two scheduled windows overlap."
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              type="number"
              min={0}
              max={1000}
              value={draft.priority}
              onChange={(event) => set('priority', event.target.value)}
            />
          )}
        </Field>

        <Field
          label="Rotation weight"
          name="rotationWeight"
          hint="Only used by the weighted strategy. 1 is normal."
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              aria-describedby={describedBy}
              type="number"
              min={1}
              max={100}
              value={draft.rotationWeight}
              onChange={(event) => set('rotationWeight', event.target.value)}
            />
          )}
        </Field>

        <label className="text-caelens-muted flex items-start gap-3 text-sm sm:col-span-2">
          <input
            type="checkbox"
            className="accent-caelens-gold mt-0.5 size-4"
            checked={draft.isEligibleForRotation}
            onChange={(event) => set('isEligibleForRotation', event.target.checked)}
          />
          <span>
            Include in rotation
            <span className="text-caelens-muted block text-xs">
              Off means it only ever appears through a schedule or a pin — useful for a campaign
              tied to one date.
            </span>
          </span>
        </label>
      </fieldset>

      <div className="border-caelens-line flex items-center gap-3 border-t pt-6">
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          {campaign ? 'Save changes' : 'Create campaign'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Discard
        </Button>
      </div>
    </form>
  );
}

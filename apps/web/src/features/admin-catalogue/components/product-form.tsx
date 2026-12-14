'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { markFields, summarise } from '@/components/ui/field-errors';
import {
  EMPTY_GRID,
  gridProblem,
  gridVariants,
  NewVariants,
  type VariantGrid,
} from '@/features/admin-catalogue/components/new-variants';
import type { ColorSummary } from '@/features/catalogue/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch, paiseToRupeeInput, rupeesToPaise } from '@/features/admin-catalogue/client';
import type { AdminProductDetail } from '@/features/admin-catalogue/types';
import type { CategorySummary } from '@/features/catalogue/types';

interface Props {
  /** The palette, needed only when creating. */
  colors?: ColorSummary[];
  categories: CategorySummary[];
  /** Absent when creating. */
  product?: AdminProductDetail;
}

/**
 * Create and edit a product.
 *
 * Prices are typed in rupees and sent in paise — the conversion happens once,
 * here at the edge, so nothing downstream has to wonder which unit it holds.
 */
export function ProductForm({ categories, product, colors = [] }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [grid, setGrid] = useState<VariantGrid>(EMPTY_GRID);
  const [publish, setPublish] = useState(false);

  const isEditing = Boolean(product);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);

    const data = new FormData(event.currentTarget);

    // Every box that is missing, at once, before anything is sent.
    const problems = {
      name: String(data.get('name') ?? '').trim().length < 2 && 'Please enter the product name.',
      categoryId: !data.get('categoryId') && 'Please choose a category.',
      basePrice: !(Number(data.get('basePrice')) >= 1) && 'Please enter a price of ₹1 or more.',
      variants: !product && gridProblem(grid, publish),
    };
    if (!markFields(problems)) {
      setError(summarise(problems));
      return;
    }

    setPending(true);
    const compareAt = String(data.get('compareAtPrice') ?? '').trim();

    const payload = {
      name: String(data.get('name') ?? '').trim(),
      slug: String(data.get('slug') ?? '').trim() || undefined,
      description: String(data.get('description') ?? '').trim(),
      shortDescription: String(data.get('shortDescription') ?? '').trim() || undefined,
      categoryId: String(data.get('categoryId') ?? ''),
      basePrice: rupeesToPaise(String(data.get('basePrice') ?? '0')),
      compareAtPrice: compareAt ? rupeesToPaise(compareAt) : null,
      material: String(data.get('material') ?? '').trim() || undefined,
      careInstructions: String(data.get('careInstructions') ?? '').trim() || undefined,
      isFeatured: data.get('isFeatured') === 'on',
    };

    try {
      if (isEditing && product) {
        await adminFetch(`/admin/catalogue/products/${product.id}`, {
          method: 'PATCH',
          json: payload,
        });
        setSaved(true);
        router.refresh();
      } else {
        const created = await adminFetch<{ id: string }>('/admin/catalogue/products', {
          method: 'POST',
          json: {
            ...payload,
            variants: gridVariants(grid),
            status: publish ? 'PUBLISHED' : 'DRAFT',
          },
        });
        // Straight into the editor, where the photographs go.
        router.push(`/admin/products/${created.id}`);
        router.refresh();
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the product.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      {saved && <Alert tone="success">Saved.</Alert>}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" name="name">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="name"
              required
              maxLength={200}
              defaultValue={product?.name}
              placeholder="Structured Overshirt"
            />
          )}
        </Field>

        <Field label="URL slug" name="slug" hint="Leave empty to generate it from the name.">
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              name="slug"
              maxLength={220}
              defaultValue={product?.slug}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              aria-describedby={describedBy}
              placeholder="structured-overshirt"
            />
          )}
        </Field>
      </div>

      <Field label="Category" name="categoryId">
        {({ inputId }) => (
          <select
            id={inputId}
            name="categoryId"
            required
            defaultValue={
              categories.find((category) => category.slug === product?.category.slug)?.id ?? ''
            }
            className="text-caelens-cream focus:border-caelens-gold/60 border-caelens-line w-full rounded-xl border bg-white/[0.04] px-4 py-3 text-sm focus:outline-none"
          >
            <option value="" disabled>
              Choose a category
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id} className="bg-caelens-surface">
                {category.name}
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field
        label="Short description"
        name="shortDescription"
        hint="One line, used on cards and in search results."
      >
        {({ inputId, describedBy }) => (
          <Input
            id={inputId}
            name="shortDescription"
            maxLength={300}
            defaultValue={product?.shortDescription ?? ''}
            aria-describedby={describedBy}
            placeholder="A shirt with the presence of a jacket."
          />
        )}
      </Field>

      <Field label="Description" name="description">
        {({ inputId }) => (
          <Textarea
            id={inputId}
            name="description"
            required
            rows={6}
            maxLength={8000}
            defaultValue={product?.description}
          />
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Price (₹)" name="basePrice">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="basePrice"
              type="number"
              min={0}
              step="1"
              required
              defaultValue={paiseToRupeeInput(product?.price)}
              placeholder="2490"
            />
          )}
        </Field>

        <Field
          label="Compare-at price (₹)"
          name="compareAtPrice"
          hint="The struck-through was-price. Must be higher, or leave empty."
        >
          {({ inputId, describedBy }) => (
            <Input
              id={inputId}
              name="compareAtPrice"
              type="number"
              min={0}
              step="1"
              defaultValue={paiseToRupeeInput(product?.compareAtPrice)}
              aria-describedby={describedBy}
            />
          )}
        </Field>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Fabric" name="material">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="material"
              maxLength={200}
              defaultValue={product?.material ?? ''}
              placeholder="100% cotton twill, 280gsm"
            />
          )}
        </Field>

        <Field label="Care" name="careInstructions">
          {({ inputId }) => (
            <Input
              id={inputId}
              name="careInstructions"
              maxLength={2000}
              defaultValue={product?.careInstructions ?? ''}
              placeholder="Machine wash cold. Line dry."
            />
          )}
        </Field>
      </div>

      <label className="text-caelens-muted flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="isFeatured"
          defaultChecked={product?.isFeatured}
          className="accent-caelens-gold size-4"
        />
        Feature this product on the homepage
      </label>

      {!isEditing && (
        <>
          <NewVariants colors={colors} value={grid} onChange={setGrid} />
          <label className="text-caelens-muted flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={publish}
              onChange={(event) => setPublish(event.target.checked)}
              className="accent-caelens-gold size-4"
            />
            Put it on the shop straight away
          </label>
        </>
      )}

      <div className="flex items-center gap-3 pt-2">
        <Button type="submit" disabled={pending}>
          {pending && <Spinner className="size-3.5" label="Saving" />}
          {isEditing ? 'Save changes' : 'Create product'}
        </Button>
      </div>
    </form>
  );
}

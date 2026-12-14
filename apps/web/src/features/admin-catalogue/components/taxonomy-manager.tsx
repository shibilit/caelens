'use client';

import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { adminFetch } from '@/features/admin-catalogue/client';
import type { CategorySummary, ColorSummary } from '@/features/catalogue/types';

/**
 * Categories and colours.
 *
 * Neither can be deleted while something uses it — the API refuses and says
 * why. Hiding is the usual answer: a category with history should stop
 * appearing, not stop having existed.
 */
export function TaxonomyManager({
  categories,
  colors,
}: {
  categories: CategorySummary[];
  colors: ColorSummary[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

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

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    setBusy('category');
    await run(
      () =>
        adminFetch('/admin/catalogue/categories', {
          method: 'POST',
          json: {
            name: String(data.get('name') ?? '').trim(),
            description: String(data.get('description') ?? '').trim() || undefined,
            position: Number(data.get('position') ?? 0),
          },
        }),
      'Category added.',
    );
    setBusy(null);
    form.reset();
  }

  async function addColor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    setBusy('color');
    await run(
      () =>
        adminFetch('/admin/catalogue/colors', {
          method: 'POST',
          json: {
            name: String(data.get('name') ?? '').trim(),
            hexCode: String(data.get('hexCode') ?? '#000000'),
            position: Number(data.get('position') ?? 0),
          },
        }),
      'Colour added.',
    );
    setBusy(null);
    form.reset();
  }

  return (
    <div className="space-y-16">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <section className="space-y-5">
        <header>
          <h2 className="text-lg font-semibold text-white">Categories</h2>
          <p className="text-caelens-muted mt-1 text-sm">
            These are the storefront&rsquo;s collections and the rail under the hero.
          </p>
        </header>

        <form
          onSubmit={addCategory}
          className="bg-caelens-surface/50 border-caelens-line grid gap-4 rounded-2xl border p-5 sm:grid-cols-[1fr_1fr_120px_auto]"
        >
          <Field label="Name" name="name">
            {({ inputId }) => <Input id={inputId} name="name" required placeholder="Jackets" />}
          </Field>

          <Field label="Description" name="description">
            {({ inputId }) => (
              <Input
                id={inputId}
                name="description"
                placeholder="Outerwear for the cooler months."
              />
            )}
          </Field>

          <Field label="Order" name="position">
            {({ inputId }) => (
              <Input id={inputId} name="position" type="number" min={0} defaultValue={0} />
            )}
          </Field>

          <div className="flex items-end">
            <Button type="submit" disabled={busy === 'category'}>
              {busy === 'category' ? (
                <Spinner className="size-3.5" label="Adding" />
              ) : (
                <Plus className="size-4" />
              )}
              Add
            </Button>
          </div>
        </form>

        <ul className="divide-caelens-line divide-y">
          {categories.map((category) => (
            <li key={category.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm text-white">{category.name}</p>
                <p className="text-caelens-muted font-mono text-xs">{category.slug}</p>
              </div>

              <div className="flex shrink-0 items-center gap-4">
                <span className="text-caelens-muted text-xs">
                  {category.productCount} published
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === category.id}
                  aria-label={`Delete ${category.name}`}
                  onClick={async () => {
                    if (!window.confirm(`Delete "${category.name}"?`)) return;
                    setBusy(category.id);
                    await run(
                      () =>
                        adminFetch(`/admin/catalogue/categories/${category.id}`, {
                          method: 'DELETE',
                        }),
                      `"${category.name}" deleted.`,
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
      </section>

      <section className="space-y-5">
        <header>
          <h2 className="text-lg font-semibold text-white">Colours</h2>
          <p className="text-caelens-muted mt-1 text-sm">
            The palette variants draw from, and the swatches shoppers filter by.
          </p>
        </header>

        <form
          onSubmit={addColor}
          className="bg-caelens-surface/50 border-caelens-line grid gap-4 rounded-2xl border p-5 sm:grid-cols-[1fr_140px_120px_auto]"
        >
          <Field label="Name" name="name">
            {({ inputId }) => <Input id={inputId} name="name" required placeholder="Charcoal" />}
          </Field>

          <Field label="Swatch" name="hexCode">
            {({ inputId }) => (
              <input
                id={inputId}
                name="hexCode"
                type="color"
                defaultValue="#1d202b"
                className="border-caelens-line h-12 w-full cursor-pointer rounded-xl border bg-white/[0.04] p-1"
              />
            )}
          </Field>

          <Field label="Order" name="position">
            {({ inputId }) => (
              <Input id={inputId} name="position" type="number" min={0} defaultValue={0} />
            )}
          </Field>

          <div className="flex items-end">
            <Button type="submit" disabled={busy === 'color'}>
              {busy === 'color' ? (
                <Spinner className="size-3.5" label="Adding" />
              ) : (
                <Plus className="size-4" />
              )}
              Add
            </Button>
          </div>
        </form>

        <ul className="divide-caelens-line divide-y">
          {colors.map((color) => (
            <li key={color.id} className="flex items-center justify-between gap-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden
                  className="size-6 shrink-0 rounded-full ring-1 ring-white/20"
                  style={{ backgroundColor: color.hexCode }}
                />
                <div className="min-w-0">
                  <p className="text-sm text-white">{color.name}</p>
                  <p className="text-caelens-muted font-mono text-xs">{color.hexCode}</p>
                </div>
              </div>

              <Button
                size="sm"
                variant="ghost"
                disabled={busy === color.id}
                aria-label={`Delete ${color.name}`}
                onClick={async () => {
                  if (!window.confirm(`Delete "${color.name}"?`)) return;
                  setBusy(color.id);
                  await run(
                    () => adminFetch(`/admin/catalogue/colors/${color.id}`, { method: 'DELETE' }),
                    `"${color.name}" deleted.`,
                  );
                  setBusy(null);
                }}
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

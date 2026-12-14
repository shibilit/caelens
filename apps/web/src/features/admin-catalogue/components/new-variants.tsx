'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { useFieldErrors } from '@/components/ui/field-errors';
import type { ColorSummary } from '@/features/catalogue/types';
import { cn } from '@/lib/utils';

export interface VariantGrid {
  colorIds: string[];
  sizes: string[];
  /** Pieces in stock, by "colour|size", as typed. */
  stock: Record<string, string>;
}

export const EMPTY_GRID: VariantGrid = { colorIds: [], sizes: [], stock: {} };

const LETTER_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const WAIST_SIZES = ['28', '30', '32', '34', '36', '38'];

/** Smallest first, whatever order they were pressed in. */
function inOrder(sizes: string[]): string[] {
  const known = [...LETTER_SIZES, ...WAIST_SIZES];
  const rank = (size: string) => (known.includes(size) ? known.indexOf(size) : known.length);
  return [...sizes].sort((a, b) => rank(a) - rank(b));
}

/** Every chosen colour in every chosen size. */
export function gridVariants(grid: VariantGrid) {
  return grid.colorIds.flatMap((colorId) =>
    inOrder(grid.sizes).map((size) => ({
      colorId,
      size,
      stock: Math.max(0, Number.parseInt(grid.stock[`${colorId}|${size}`] ?? '', 10) || 0),
    })),
  );
}

/** What is half-chosen, in words, or nothing. */
export function gridProblem(grid: VariantGrid, publishing: boolean): string | false {
  if (grid.colorIds.length > 0 && grid.sizes.length === 0) return 'Please choose the sizes too.';
  if (grid.sizes.length > 0 && grid.colorIds.length === 0) return 'Please choose a colour too.';
  if (publishing && grid.sizes.length === 0) {
    return 'Please choose a colour and a size before publishing.';
  }
  return false;
}

/** Colours, sizes and stock, chosen on the same screen as the product itself. */
export function NewVariants({
  colors,
  value,
  onChange,
}: {
  colors: ColorSummary[];
  value: VariantGrid;
  onChange: (next: VariantGrid) => void;
}) {
  const problem = useFieldErrors((state) => state.errors.variants);
  const clear = useFieldErrors((state) => state.clear);
  const [extra, setExtra] = useState('');
  const [offered, setOffered] = useState<string[]>([]);

  const sizes = [...LETTER_SIZES, ...WAIST_SIZES, ...offered];

  function change(next: VariantGrid) {
    clear('variants');
    onChange(next);
  }

  const toggle = (list: string[], item: string) =>
    list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];

  function addSize() {
    const size = extra.trim().toUpperCase();
    if (!size) return;

    if (!sizes.includes(size)) setOffered((previous) => [...previous, size]);
    if (!value.sizes.includes(size)) change({ ...value, sizes: [...value.sizes, size] });
    setExtra('');
  }

  return (
    <fieldset
      aria-invalid={problem ? true : undefined}
      tabIndex={-1}
      className={cn('space-y-5 border p-5', problem ? 'border-red-600' : 'border-caelens-line')}
    >
      <legend className="px-2 text-sm font-medium">Colours, sizes and stock</legend>

      {problem && <p className="text-xs text-red-300">{problem}</p>}

      <div>
        <p className="text-caelens-muted text-xs">Colours</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {colors.map((color) => {
            const chosen = value.colorIds.includes(color.id);
            return (
              <button
                key={color.id}
                type="button"
                aria-pressed={chosen}
                onClick={() => change({ ...value, colorIds: toggle(value.colorIds, color.id) })}
                className={cn(
                  'flex items-center gap-2 border px-3 py-2 text-xs',
                  chosen ? 'border-caelens-ink font-medium' : 'border-caelens-line',
                )}
              >
                <span
                  aria-hidden
                  className="border-caelens-line size-4 rounded-full border"
                  style={{ backgroundColor: color.hexCode }}
                />
                {color.name}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-caelens-muted text-xs">Sizes</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {sizes.map((size) => {
            const chosen = value.sizes.includes(size);
            return (
              <button
                key={size}
                type="button"
                aria-pressed={chosen}
                onClick={() => change({ ...value, sizes: toggle(value.sizes, size) })}
                className={cn(
                  'min-w-11 border px-3 py-2 text-xs',
                  chosen
                    ? 'bg-caelens-ink text-caelens-light border-caelens-ink'
                    : 'border-caelens-line',
                )}
              >
                {size}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex max-w-xs gap-2">
          <Input
            aria-label="Another size"
            placeholder="Another size"
            value={extra}
            maxLength={20}
            onChange={(event) => setExtra(event.target.value)}
            onKeyDown={(event) => {
              // Enter here adds the size; it must not save the whole product.
              if (event.key === 'Enter') {
                event.preventDefault();
                addSize();
              }
            }}
          />
          <Button type="button" variant="outline" size="sm" onClick={addSize}>
            <Plus className="size-4" aria-hidden />
            Add
          </Button>
        </div>
      </div>

      {value.colorIds.length > 0 && value.sizes.length > 0 && (
        <div className="overflow-x-auto">
          <p className="text-caelens-muted text-xs">
            Pieces in stock. Leave a box empty for none yet.
          </p>
          <table className="mt-2 text-sm">
            <thead>
              <tr>
                <th className="pr-4 text-left text-xs font-normal">Colour</th>
                {inOrder(value.sizes).map((size) => (
                  <th key={size} className="px-1 text-xs font-normal">
                    {size}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {value.colorIds.map((colorId) => {
                const name = colors.find((color) => color.id === colorId)?.name ?? '';
                return (
                  <tr key={colorId}>
                    <th className="pr-4 text-left font-normal">{name}</th>
                    {inOrder(value.sizes).map((size) => (
                      <td key={size} className="p-1">
                        <input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          aria-label={`Stock of ${name} in size ${size}`}
                          value={value.stock[`${colorId}|${size}`] ?? ''}
                          onChange={(event) =>
                            change({
                              ...value,
                              stock: {
                                ...value.stock,
                                [`${colorId}|${size}`]: event.target.value,
                              },
                            })
                          }
                          className="border-caelens-line focus:border-caelens-ink w-16 border bg-transparent px-2 py-2 text-center focus:outline-none"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </fieldset>
  );
}

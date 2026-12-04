import type { GarmentShape } from '@/components/home/garment-silhouette';

/**
 * Garment measurements for the size guide, in inches.
 *
 * PLACEHOLDERS: these are standard Indian menswear figures, not the
 * supplier's. Replace them with the supplier's own spec sheet before launch
 * (README, Known gaps) — a size guide that disagrees with the garment is a
 * return waiting to happen.
 */
export interface SizeChart {
  /** What the chart is for, as a heading. */
  title: string;
  /** How the garment was measured, in one line. The unit is added by the guide. */
  howMeasured: string;
  columns: Array<{ key: string; label: string; hint: string }>;
  rows: Array<{ size: string; values: Record<string, number> }>;
}

const TOP_HOW = 'Measured on the garment laid flat.';

const CHARTS: Record<GarmentShape, SizeChart> = {
  shirt: {
    title: 'Shirts',
    howMeasured: TOP_HOW,
    columns: [
      { key: 'chest', label: 'Chest', hint: 'Armpit to armpit, doubled.' },
      { key: 'length', label: 'Length', hint: 'Shoulder seam to hem, at the back.' },
      { key: 'shoulder', label: 'Shoulder', hint: 'Seam to seam, across the back.' },
    ],
    rows: [
      { size: 'S', values: { chest: 38, length: 28, shoulder: 17 } },
      { size: 'M', values: { chest: 40, length: 29, shoulder: 17.5 } },
      { size: 'L', values: { chest: 42, length: 30, shoulder: 18 } },
      { size: 'XL', values: { chest: 44, length: 31, shoulder: 18.5 } },
      { size: 'XXL', values: { chest: 46, length: 32, shoulder: 19 } },
    ],
  },
  crew: {
    title: 'T-shirts',
    howMeasured: TOP_HOW,
    columns: [
      { key: 'chest', label: 'Chest', hint: 'Armpit to armpit, doubled.' },
      { key: 'length', label: 'Length', hint: 'Shoulder seam to hem, at the back.' },
      { key: 'shoulder', label: 'Shoulder', hint: 'Seam to seam, across the back.' },
    ],
    rows: [
      { size: 'S', values: { chest: 38, length: 27, shoulder: 16.5 } },
      { size: 'M', values: { chest: 40, length: 28, shoulder: 17 } },
      { size: 'L', values: { chest: 42, length: 29, shoulder: 17.5 } },
      { size: 'XL', values: { chest: 44, length: 30, shoulder: 18 } },
      { size: 'XXL', values: { chest: 46, length: 31, shoulder: 18.5 } },
    ],
  },
  hoodie: {
    title: 'Hoodies',
    howMeasured: `${TOP_HOW} Cut relaxed — size down for a closer fit.`,
    columns: [
      { key: 'chest', label: 'Chest', hint: 'Armpit to armpit, doubled.' },
      { key: 'length', label: 'Length', hint: 'Shoulder seam to hem, at the back.' },
      { key: 'sleeve', label: 'Sleeve', hint: 'Shoulder seam to cuff.' },
    ],
    rows: [
      { size: 'S', values: { chest: 40, length: 27, sleeve: 25 } },
      { size: 'M', values: { chest: 42, length: 28, sleeve: 25.5 } },
      { size: 'L', values: { chest: 44, length: 29, sleeve: 26 } },
      { size: 'XL', values: { chest: 46, length: 30, sleeve: 26.5 } },
      { size: 'XXL', values: { chest: 48, length: 31, sleeve: 27 } },
    ],
  },
  pants: {
    title: 'Trousers',
    howMeasured: 'Measured on the garment laid flat. The size is the waist.',
    columns: [
      { key: 'waist', label: 'Waist', hint: 'Across the top of the waistband, doubled.' },
      { key: 'hip', label: 'Hip', hint: 'Across the widest point, doubled.' },
      { key: 'inseam', label: 'Inseam', hint: 'Crotch seam to hem.' },
    ],
    rows: [
      { size: '30', values: { waist: 30, hip: 38, inseam: 31 } },
      { size: '32', values: { waist: 32, hip: 40, inseam: 31 } },
      { size: '34', values: { waist: 34, hip: 42, inseam: 31.5 } },
      { size: '36', values: { waist: 36, hip: 44, inseam: 31.5 } },
      { size: '38', values: { waist: 38, hip: 46, inseam: 32 } },
    ],
  },
};

/**
 * The chart for a garment, trimmed to the sizes it actually comes in, so the
 * guide never lists a size that cannot be bought. Null when none of its
 * sizes are on the chart — better no guide than a wrong one.
 */
export function sizeChartFor(shape: GarmentShape, sizes: string[]): SizeChart | null {
  const chart = CHARTS[shape];
  const offered = new Set(sizes);
  const rows = chart.rows.filter((row) => offered.has(row.size));
  return rows.length > 0 ? { ...chart, rows } : null;
}

/** Inches as centimetres, to the nearest whole one. */
export function toCentimetres(inches: number): number {
  return Math.round(inches * 2.54);
}

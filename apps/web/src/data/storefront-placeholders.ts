/**
 * What is left of the storefront's placeholder data.
 *
 * The catalogue became live data in M3 and the hero's copy, artwork and
 * scheduling became live campaign data in M5. These swatches are the last
 * of it: they are a colourway control the reference design calls for, and
 * they stay decorative until variant selection moves into the hero.
 */
export const HERO_SWATCHES = [
  // Sampled from the reference design.
  { id: 'sand', label: 'Sand', hex: '#d3b194' },
  { id: 'olive', label: 'Olive', hex: '#484629' },
  { id: 'ink', label: 'Ink', hex: '#1d202b' },
  { id: 'black', label: 'Black', hex: '#0a0a0a' },
] as const;

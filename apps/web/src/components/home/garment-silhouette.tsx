export type GarmentShape = 'shirt' | 'crew' | 'hoodie' | 'pants';

const SHAPE_BY_CATEGORY: Record<string, GarmentShape> = {
  shirts: 'shirt',
  't-shirts': 'crew',
  hoodies: 'hoodie',
  trousers: 'pants',
};

/**
 * The silhouette for a product in this category. The category is the only
 * signal available — it is a placeholder, not a guess the code depends on.
 */
export function shapeForCategory(categorySlug: string): GarmentShape {
  return SHAPE_BY_CATEGORY[categorySlug] ?? 'shirt';
}

interface Props {
  shape: GarmentShape;
  /** Fabric colour of the garment. */
  color: string;
  className?: string;
}

/**
 * Hanging-garment placeholder.
 *
 * Product photography does not exist yet, so each tile draws the garment as a
 * flat silhouette in its real colourway. M3 replaces these tiles with the
 * uploaded product images; the card around them does not change.
 */
export function GarmentSilhouette({ shape, color, className }: Props) {
  return (
    <svg
      viewBox="0 0 200 270"
      className={className}
      role="presentation"
      aria-hidden
      focusable="false"
    >
      {/* Hanger */}
      <g fill="none" stroke="#8a7a67" strokeWidth="3" strokeLinecap="round">
        <path d="M100 26c0-6 7-9 7-3" />
        <path d="M100 30v12" />
        <path d="m100 42-36 26h72l-36-26" strokeLinejoin="round" />
      </g>

      <g fill={color}>
        {shape === 'pants' ? (
          <path d="M68 64h64l3 24-6 168h-27l-5-110-5 110H65l-6-168z" />
        ) : (
          <>
            {/* Torso */}
            <path
              d={
                shape === 'hoodie'
                  ? 'M74 66c6 10 46 10 52 0l22 10c12 6 18 16 20 30l6 36-26 10-8-24v114H76V128l-8 24-26-10 6-36c2-14 8-24 20-30z'
                  : shape === 'crew'
                    ? 'M76 66c5 9 43 9 48 0l24 10c11 5 17 14 19 27l6 34-25 10-7-22v113H78V125l-7 22-25-10 6-34c2-13 8-22 19-27z'
                    : 'M78 64c4 10 40 10 44 0l26 11c10 5 15 13 17 25l6 35-24 10-7-22v115H60V123l-7 22-24-10 6-35c2-12 7-20 17-25z'
              }
            />
            {shape === 'hoodie' && (
              <path
                d="M74 66c6 12 46 12 52 0 6 8 4 20-6 26-12 7-28 7-40 0-10-6-12-18-6-26z"
                opacity="0.72"
              />
            )}
          </>
        )}
      </g>

      {/* Button placket, so shirts read differently from knitwear. */}
      {shape === 'shirt' && (
        <line
          x1="100"
          y1="76"
          x2="100"
          y2="236"
          stroke="#ffffff"
          strokeOpacity="0.22"
          strokeWidth="2"
        />
      )}
    </svg>
  );
}

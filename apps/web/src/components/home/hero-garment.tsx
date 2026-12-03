import Image from 'next/image';

export interface HeroGarment {
  /** Image URL. A transparent PNG or WebP cutout gives the best result. */
  url: string;
  /**
   * GLB/glTF model. When present the 3D hero renders it instead of the
   * image; the image stays as the poster for devices that fall back.
   */
  modelUrl?: string | null;
  /** Accessible description. Empty string marks the image as decorative. */
  alt?: string;
  /** Draw the halo and orbit rings. Off when the artwork already has them. */
  showRings?: boolean;
  /** Soften the edges of a shot that is not a transparent cutout. */
  maskEdges?: boolean;
  /** Size relative to the slot, as a percentage. */
  scalePercent?: number;
  /** Vertical nudge, as a percentage of the slot. Negative moves it up. */
  offsetYPercent?: number;
}

export const DEFAULT_HERO_GARMENT: HeroGarment = {
  url: '/images/hero/garment-overshirt-sand.webp',
  modelUrl: null,
  alt: 'Sand overshirt worn over a white tee, on a wooden hanger',
  // The artwork already contains its halo and orbit ring.
  showRings: false,
  maskEdges: false,
  scalePercent: 100,
  offsetYPercent: 0,
};

/** Feathers a rectangular garment photograph into its background. Shared with the lookbook. */
export const SOFT_EDGE_MASK =
  'radial-gradient(ellipse 43% 41% at 50% 49%, #000 34%, rgba(0,0,0,0.5) 70%, transparent 96%)';

/**
 * The garment that floats at the centre of the hero.
 *
 * How it is displayed is data, not markup, so the Homepage Experience Manager
 * can swap the image and its framing without a deploy. M4 replaces this with a
 * Three.js canvas, keeping the same slot and the same poster fallback so
 * nothing around it has to change.
 */
export function HeroGarmentLayer({ garment }: { garment: HeroGarment }) {
  const { showRings = true, maskEdges = false, scalePercent = 100, offsetYPercent = 0 } = garment;

  const scale = Math.min(200, Math.max(40, scalePercent));
  const offsetY = Math.min(40, Math.max(-40, offsetYPercent));

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[620px]">
      {/* A warm pool of light, so a dark garment still reads against the
          photograph. Harmless behind a light one. */}
      <div
        aria-hidden
        className="absolute -inset-[10%] rounded-full bg-[radial-gradient(circle_at_50%_48%,rgba(236,198,154,0.30),rgba(190,140,95,0.12)_48%,transparent_72%)] blur-2xl"
      />

      {showRings && (
        <>
          {/* Halo above the hanger. */}
          <div
            aria-hidden
            className="animate-halo-pulse absolute top-[7%] left-1/2 h-[13%] w-[52%] -translate-x-1/2 rounded-[50%] border-2 border-[#fff6df] shadow-[0_0_55px_rgba(255,220,170,0.75),0_0_18px_rgba(255,246,223,0.9),inset_0_0_26px_rgba(222,180,146,0.5)]"
          />
          {/* Orbit rings. M4 replaces these with real geometry in 3D. */}
          <div
            aria-hidden
            className="animate-halo-pulse absolute top-[54%] left-1/2 h-[44%] w-[94%] -translate-x-1/2 -translate-y-1/2 -rotate-[12deg] rounded-[50%] border border-[#e8bd92]/60 shadow-[0_0_30px_rgba(221,166,109,0.22),inset_0_0_30px_rgba(221,166,109,0.10)]"
          />
          <div
            aria-hidden
            className="absolute top-[60%] left-1/2 h-[28%] w-[66%] -translate-x-1/2 -translate-y-1/2 rotate-[7deg] rounded-[50%] border border-[#e8bd92]/28"
          />
        </>
      )}

      <div
        className="animate-garment-float absolute inset-0 flex items-center justify-center"
        style={offsetY ? { transform: `translateY(${offsetY}%)` } : undefined}
      >
        <Image
          src={garment.url}
          alt={garment.alt ?? ''}
          width={1312}
          height={1199}
          priority
          sizes="(max-width: 1024px) 90vw, 620px"
          className="h-auto max-w-none object-contain drop-shadow-[0_28px_45px_rgba(0,0,0,0.45)] select-none"
          style={{
            width: `${scale}%`,
            ...(maskEdges ? { maskImage: SOFT_EDGE_MASK, WebkitMaskImage: SOFT_EDGE_MASK } : {}),
          }}
        />
      </div>

      {/* Contact shadow on the floor. */}
      <div
        aria-hidden
        className="absolute bottom-[9%] left-1/2 h-[5%] w-[42%] -translate-x-1/2 rounded-[50%] bg-black/55 blur-2xl"
      />
    </div>
  );
}

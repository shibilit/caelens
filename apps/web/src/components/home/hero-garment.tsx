import Image from 'next/image';

/**
 * Static hero garment with its golden rings.
 *
 * This is the M1/M2 stand-in for the real scene: M4 replaces the image and the
 * CSS rings with a Three.js canvas, keeping this component's position, framing
 * and poster fallback so the swap is invisible to the rest of the page.
 */
export function HeroGarment({ alt }: { alt: string }) {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[620px]">
      {/* Lit studio backdrop. The garment is dark, so it needs a warm pool of
          light behind it to read as a silhouette. */}
      <div
        aria-hidden
        className="absolute -inset-[12%] rounded-full bg-[radial-gradient(circle_at_50%_48%,rgba(232,192,148,0.50),rgba(190,140,95,0.22)_48%,transparent_72%)] blur-2xl"
      />
      <div
        aria-hidden
        className="absolute inset-[14%] rounded-full bg-[radial-gradient(circle_at_50%_46%,rgba(248,226,198,0.38),transparent_66%)] blur-3xl"
      />

      {/* Halo above the hanger. */}
      <div
        aria-hidden
        className="animate-halo-pulse border-caelens-gold/90 absolute top-[7%] left-1/2 h-[13%] w-[52%] -translate-x-1/2 rounded-[50%] border-2 shadow-[0_0_45px_rgba(221,166,109,0.6),inset_0_0_22px_rgba(221,166,109,0.4)]"
      />

      {/* Orbit ring: a still ellipse with a travelling gold glint. */}
      <div
        aria-hidden
        className="absolute top-[52%] left-1/2 h-[46%] w-[96%] -translate-x-1/2 -translate-y-1/2 -rotate-[13deg]"
      >
        <div className="border-caelens-gold/40 absolute inset-0 rounded-[50%] border" />
        <div className="animate-ring-spin border-t-caelens-gold/85 absolute inset-0 rounded-[50%] border-2 border-transparent" />
      </div>

      {/* Second, tighter ring for depth. */}
      <div
        aria-hidden
        className="absolute top-[58%] left-1/2 h-[30%] w-[70%] -translate-x-1/2 -translate-y-1/2 rotate-[8deg]"
      >
        <div className="border-caelens-gold/25 absolute inset-0 rounded-[50%] border" />
        <div className="animate-ring-spin-reverse border-b-caelens-gold/55 absolute inset-0 rounded-[50%] border border-transparent" />
      </div>

      {/* The garment. The PNG ships on a dark studio backdrop, so a radial mask
          dissolves its rectangular edges into the hero. */}
      <div className="animate-garment-float absolute inset-0 flex items-center justify-center">
        <Image
          src="/images/hero/garment-jacket-black.png"
          alt={alt}
          width={1920}
          height={1400}
          priority
          sizes="(max-width: 1024px) 90vw, 620px"
          className="h-auto w-[112%] max-w-none [mask-image:radial-gradient(ellipse_52%_50%_at_50%_50%,#000_62%,transparent_100%)] object-contain brightness-[1.5] contrast-[1.12] drop-shadow-[0_28px_45px_rgba(0,0,0,0.55)] select-none [-webkit-mask-image:radial-gradient(ellipse_52%_50%_at_50%_50%,#000_62%,transparent_100%)]"
        />
      </div>

      {/* Contact shadow on the floor. */}
      <div
        aria-hidden
        className="absolute bottom-[9%] left-1/2 h-[5%] w-[42%] -translate-x-1/2 rounded-[50%] bg-black/60 blur-2xl"
      />
    </div>
  );
}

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
        className="absolute -inset-[10%] rounded-full bg-[radial-gradient(circle_at_50%_48%,rgba(236,198,154,0.34),rgba(190,140,95,0.14)_48%,transparent_72%)] blur-2xl"
      />
      <div
        aria-hidden
        className="absolute inset-[14%] rounded-full bg-[radial-gradient(circle_at_50%_46%,rgba(250,232,208,0.26),transparent_66%)] blur-3xl"
      />

      {/* Halo above the hanger. */}
      <div
        aria-hidden
        className="animate-halo-pulse absolute top-[7%] left-1/2 h-[13%] w-[52%] -translate-x-1/2 rounded-[50%] border-2 border-[#fff6df] shadow-[0_0_55px_rgba(255,220,170,0.75),0_0_18px_rgba(255,246,223,0.9),inset_0_0_26px_rgba(222,180,146,0.5)]"
      />

      {/* Orbit rings. Clean static ellipses, as in the reference; M4 replaces
          them with real geometry orbiting the garment in 3D. */}
      <div
        aria-hidden
        className="animate-halo-pulse absolute top-[54%] left-1/2 h-[44%] w-[94%] -translate-x-1/2 -translate-y-1/2 -rotate-[12deg] rounded-[50%] border border-[#e8bd92]/60 shadow-[0_0_30px_rgba(221,166,109,0.22),inset_0_0_30px_rgba(221,166,109,0.10)]"
      />
      <div
        aria-hidden
        className="absolute top-[60%] left-1/2 h-[28%] w-[66%] -translate-x-1/2 -translate-y-1/2 rotate-[7deg] rounded-[50%] border border-[#e8bd92]/28"
      />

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
          className="h-auto w-[112%] max-w-none [mask-image:radial-gradient(ellipse_43%_41%_at_50%_49%,#000_34%,rgba(0,0,0,0.5)_70%,transparent_96%)] object-contain brightness-[1.55] contrast-[1.15] drop-shadow-[0_28px_45px_rgba(0,0,0,0.55)] saturate-[1.05] select-none [-webkit-mask-image:radial-gradient(ellipse_43%_41%_at_50%_49%,#000_34%,rgba(0,0,0,0.5)_70%,transparent_96%)]"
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

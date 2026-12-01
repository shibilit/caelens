'use client';

/**
 * Studio lighting for the hero.
 *
 * A three-point rig: a warm key from the upper right matching the window
 * light in the backdrop photograph, a cool fill from the left so the shadow
 * side does not go black, and a rim behind to separate the garment from the
 * scene. Mounted once and never unmounted — the campaign system in M5 swaps
 * garments underneath this, not the lighting.
 */
export function StudioLighting({ intensity = 1 }: { intensity?: number }) {
  return (
    <>
      {/* Ambient floor, so nothing is ever pure black. */}
      <ambientLight intensity={0.55 * intensity} color="#f4e3cf" />

      {/* Key: warm, from the upper right, matching the backdrop's window. */}
      <directionalLight position={[4, 5, 4]} intensity={2.1 * intensity} color="#ffd9ab" />

      {/* Fill: cooler, weaker, from the left. */}
      <directionalLight position={[-5, 1.5, 3]} intensity={0.7 * intensity} color="#cfd8e8" />

      {/* Rim: behind and above, lifting the garment off the backdrop. */}
      <directionalLight position={[-1, 3, -5]} intensity={1.3 * intensity} color="#ffe9c8" />

      {/* A soft bounce from below, as a floor would give. */}
      <hemisphereLight args={['#f6e6d2', '#241c16', 0.45 * intensity]} />
    </>
  );
}

'use client';

import { Canvas } from '@react-three/fiber';
import { useRef } from 'react';
import { ACESFilmicToneMapping } from 'three';

import { useIsVisible } from '@/three/performance/use-scene-capability';
import { HeroScene, type HeroSceneProps } from '@/three/scenes/hero-scene';

/**
 * The WebGL surface the hero scene lives on.
 *
 * Transparent, so the photographic backdrop behind it shows through and the
 * scene composites onto it rather than replacing it. Pointer events pass
 * through: the hero's buttons and links sit above this and must stay
 * clickable.
 *
 * Rendering stops when the hero scrolls out of view. A render loop running
 * behind three screens of product grid is pure battery drain, and the PRD
 * calls it out (§14).
 */
export function HeroCanvas(props: HeroSceneProps) {
  const holder = useRef<HTMLDivElement>(null);
  const visible = useIsVisible(holder);

  return (
    <div ref={holder} aria-hidden className="pointer-events-none absolute inset-0">
      <Canvas
        // Clamped: a 3x device pixel ratio quadruples the fragment cost for
        // a decorative scene nobody is inspecting pixel by pixel.
        dpr={[1, 2]}
        frameloop={visible ? 'always' : 'never'}
        gl={{
          alpha: true,
          antialias: true,
          // The page already has a backdrop; clearing to transparent lets it
          // through instead of painting over it.
          powerPreference: 'high-performance',
          toneMapping: ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        camera={{ position: [0, 0.15, 6.4], fov: 38, near: 0.1, far: 60 }}
        // Nothing in the scene is interactive, so skip raycasting entirely.
        events={undefined}
      >
        <HeroScene {...props} />
      </Canvas>
    </div>
  );
}

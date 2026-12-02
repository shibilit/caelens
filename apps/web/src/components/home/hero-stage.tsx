'use client';

import dynamic from 'next/dynamic';

import { HeroGarmentLayer, type HeroGarment } from '@/components/home/hero-garment';
import { usePointerTracker } from '@/three/performance/pointer';
import { useSceneCapability } from '@/three/performance/use-scene-capability';
import type { RingTheme } from '@/three/rings/golden-rings';

/**
 * Three.js is ~600KB. Loading it in the main bundle would delay the first
 * paint of a storefront whose job is to sell clothes, for a decoration most
 * visitors on phones will never see. It arrives after the page does, and
 * never on a device that will fall back anyway.
 */
const HeroCanvas = dynamic(
  () => import('@/three/canvas/hero-canvas').then((module) => module.HeroCanvas),
  { ssr: false },
);

/**
 * Decides what fills the garment slot.
 *
 * The static poster renders first, always — on the server, in the first
 * paint, and permanently on any device that cannot or should not run WebGL.
 * The 3D scene then composites over it. The poster is not a loading state to
 * be replaced; it is the floor the scene is built on, which is why it stays
 * mounted underneath.
 *
 * `garmentKey` identifies the campaign. The canvas itself is never
 * remounted on a change — doing so would tear down the WebGL context and
 * restart the rings. The key is passed *into* the scene, where the
 * transition controller uses it to decide that a new garment has arrived.
 */
export function HeroStage({
  garmentKey,
  garment,
  ringTheme,
  lightIntensity = 1,
}: {
  garmentKey: string;
  garment: HeroGarment;
  ringTheme?: RingTheme;
  lightIntensity?: number;
}) {
  const { render3D } = useSceneCapability();

  usePointerTracker(render3D);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[620px]">
      <div
        // Hidden from sight but still laid out, so the slot keeps its size
        // and the page never shifts when the scene arrives.
        className={render3D ? 'opacity-0 transition-opacity duration-700' : ''}
      >
        {/* Keyed, so a campaign change on a device without WebGL still
            fades rather than cutting. */}
        <div key={garmentKey} className={render3D ? undefined : 'animate-copy-in'}>
          <HeroGarmentLayer garment={garment} />
        </div>
      </div>

      {render3D && (
        <HeroCanvas
          garmentKey={garmentKey}
          imageUrl={garment.url}
          modelUrl={garment.modelUrl ?? null}
          showRings={garment.showRings ?? true}
          ringTheme={ringTheme}
          scalePercent={garment.scalePercent ?? 100}
          maskEdges={garment.maskEdges ?? false}
          lightIntensity={lightIntensity}
        />
      )}
    </div>
  );
}

'use client';

import { Suspense } from 'react';

import { HeroCamera } from '@/three/camera/hero-camera';
import { GarmentModel } from '@/three/garments/garment-model';
import { GarmentPlane } from '@/three/garments/garment-plane';
import { StudioLighting } from '@/three/lighting/studio-lighting';
import { GoldenRings, type RingTheme } from '@/three/rings/golden-rings';

export interface HeroSceneProps {
  /** Transparent cutout shown when there is no model. */
  imageUrl: string;
  /** GLB/glTF. When present it replaces the cutout. */
  modelUrl?: string | null;
  /** Draw the orbit rings. Off when the artwork already contains them. */
  showRings: boolean;
  ringTheme?: RingTheme;
  /** Size of the garment in the slot, as a percentage. */
  scalePercent?: number;
}

/**
 * The one reusable hero scene.
 *
 * PRD §9.1 and §22.4: camera, lighting and rings are mounted once and stay
 * mounted. Only the garment changes. That is what lets M5 swap campaigns
 * without rebuilding the scene, and it is why the garment is the only thing
 * inside a Suspense boundary here — a model still loading must not take the
 * lights and rings down with it.
 */
export function HeroScene({
  imageUrl,
  modelUrl,
  showRings,
  ringTheme,
  scalePercent = 100,
}: HeroSceneProps) {
  const height = 3.2 * (Math.min(200, Math.max(40, scalePercent)) / 100);

  return (
    <>
      <HeroCamera />
      <StudioLighting />

      {showRings && <GoldenRings theme={ringTheme} radius={height * 0.67} />}

      <Suspense fallback={null}>
        {modelUrl ? (
          <GarmentModel url={modelUrl} height={height} />
        ) : (
          <GarmentPlane url={imageUrl} height={height} />
        )}
      </Suspense>
    </>
  );
}

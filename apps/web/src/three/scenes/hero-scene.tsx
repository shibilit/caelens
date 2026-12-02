'use client';

import { Suspense, useMemo } from 'react';

import { HeroCamera } from '@/three/camera/hero-camera';
import { GarmentModel } from '@/three/garments/garment-model';
import { StudioLighting } from '@/three/lighting/studio-lighting';
import { GoldenRings, type RingTheme } from '@/three/rings/golden-rings';
import { GarmentTransitionController } from '@/three/transitions/garment-transition-controller';

export interface HeroSceneProps {
  /** Identity of the garment. A change here starts a transition. */
  garmentKey: string;
  /** Transparent cutout shown when there is no model. */
  imageUrl: string;
  /** GLB/glTF. When present it replaces the cutout. */
  modelUrl?: string | null;
  /** Draw the orbit rings. Off when the artwork already contains them. */
  showRings: boolean;
  ringTheme?: RingTheme;
  /** Size of the garment in the slot, as a percentage. */
  scalePercent?: number;
  /** Soften the frame of a shot that is not a transparent cutout. */
  maskEdges?: boolean;
  /** Multiplier on the studio rig, from the campaign's theme. */
  lightIntensity?: number;
}

/**
 * The one reusable hero scene.
 *
 * PRD §9.1 and §22.4: camera, lighting and rings mount once and stay
 * mounted. Only the garment changes, and it changes through the transition
 * controller — so the rings keep turning across a campaign change and the
 * hero is never empty while the next garment loads.
 */
export function HeroScene({
  garmentKey,
  imageUrl,
  modelUrl,
  showRings,
  ringTheme,
  scalePercent = 100,
  maskEdges = false,
  lightIntensity = 1,
}: HeroSceneProps) {
  const height = 3.2;

  // Held stable: the controller watches this object to decide that a new
  // garment has arrived, and a fresh literal every render would have it
  // re-examine its layers on every parent update.
  const garment = useMemo(
    () => ({ key: garmentKey, imageUrl, scalePercent, maskEdges }),
    [garmentKey, imageUrl, scalePercent, maskEdges],
  );

  return (
    <>
      <HeroCamera />
      <StudioLighting intensity={lightIntensity} />

      {showRings && <GoldenRings theme={ringTheme} radius={height * 0.67} />}

      {modelUrl ? (
        // A model has its own loader and suspends; the rings and lights sit
        // outside this boundary so they never blank while it arrives.
        <Suspense fallback={null}>
          <GarmentModel url={modelUrl} height={height * (scalePercent / 100)} />
        </Suspense>
      ) : (
        <GarmentTransitionController garment={garment} height={height} />
      )}
    </>
  );
}

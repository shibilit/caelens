'use client';

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { MathUtils } from 'three';

import { heroPointer } from '@/three/performance/pointer';

/**
 * The hero camera, and the pointer parallax that gives the scene depth.
 *
 * The camera itself barely moves — a couple of degrees either way. The effect
 * is meant to read as "this is a space, not a picture", not as a toy that
 * follows the mouse. Movement is damped so it keeps drifting for a moment
 * after the pointer stops, which is what makes it feel physical.
 *
 * PRD §9.5: the camera stays mounted when the garment changes. Nothing here
 * knows which garment is on stage.
 */
export function HeroCamera({
  parallax = 1,
  /** Damping factor per second; lower is lazier. */
  damping = 2.4,
}: {
  parallax?: number;
  damping?: number;
}) {
  // The resting position, captured on the first frame rather than during
  // render: the camera belongs to the renderer, not to React.
  const base = useRef<{ x: number; y: number } | null>(null);

  useFrame((state, delta) => {
    const { camera } = state;

    base.current ??= { x: camera.position.x, y: camera.position.y };

    // -1..1 across the viewport, and 0 until the pointer moves, so an
    // untouched scene simply sits still.
    const targetX = base.current.x + heroPointer.x * 0.42 * parallax;
    const targetY = base.current.y + heroPointer.y * 0.26 * parallax;

    // Frame-rate independent damping: the same motion at 60 and 144 Hz.
    camera.position.x = MathUtils.damp(camera.position.x, targetX, damping, delta);
    camera.position.y = MathUtils.damp(camera.position.y, targetY, damping, delta);

    // Always look at the garment, so the parallax orbits it rather than
    // sliding the whole scene sideways.
    camera.lookAt(0, 0, 0);
  });

  return null;
}

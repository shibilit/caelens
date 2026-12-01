'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { AdditiveBlending, Group, TorusGeometry } from 'three';

export interface RingTheme {
  /** Ring colour. The theme's accent, gold by default. */
  color: string;
  /** Revolutions per second. Small numbers; 0.08 is a slow drift. */
  speed: number;
  /** Overall brightness of the halo. */
  intensity: number;
}

export const DEFAULT_RING_THEME: RingTheme = {
  color: '#ddA66d',
  speed: 0.08,
  intensity: 1,
};

/**
 * The golden rings.
 *
 * These are real geometry at a real depth, which is the whole point of doing
 * the hero in 3D: a ring centred on the garment passes *behind* it on the far
 * side and in front on the near side. CSS can draw an ellipse, but it cannot
 * put half of one behind the subject.
 *
 * PRD §9.4: the rings keep turning while the garment changes. They are a
 * sibling of the garment, never a child, so swapping one never touches the
 * other.
 */
export function GoldenRings({
  theme = DEFAULT_RING_THEME,
  /** Radius of the main orbit, in world units. */
  radius = 2.15,
}: {
  theme?: RingTheme;
  radius?: number;
}) {
  const orbit = useRef<Group>(null);
  const inner = useRef<Group>(null);
  const halo = useRef<Group>(null);

  // Geometry is created once and shared. Rebuilding a torus every render
  // would churn GPU buffers for no visual difference.
  const geometries = useMemo(
    () => ({
      orbit: new TorusGeometry(radius, 0.012, 16, 240),
      inner: new TorusGeometry(radius * 0.66, 0.008, 12, 200),
      halo: new TorusGeometry(radius * 0.62, 0.02, 20, 220),
    }),
    [radius],
  );

  useFrame((_state, delta) => {
    const turn = theme.speed * Math.PI * 2 * delta;

    if (orbit.current) orbit.current.rotation.y += turn;
    // Counter-rotating, and slower, so the two never beat against each other
    // into a visible pattern.
    if (inner.current) inner.current.rotation.y -= turn * 0.62;
    if (halo.current) halo.current.rotation.y += turn * 0.35;
  });

  return (
    <>
      {/* Halo above the garment: nearly flat, bright, the brightest thing in
          the scene after the key light. */}
      <group ref={halo} position={[0, 1.72, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <mesh geometry={geometries.halo}>
          <meshBasicMaterial
            color="#fff3dd"
            transparent
            opacity={0.95 * theme.intensity}
            blending={AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Main orbit, tilted so it reads as a ring around the garment rather
          than a circle drawn on top of it. */}
      <group ref={orbit} rotation={[0, 0, -0.21]}>
        <mesh geometry={geometries.orbit} rotation={[Math.PI / 2 - 0.34, 0, 0]}>
          <meshBasicMaterial
            color={theme.color}
            transparent
            opacity={0.85 * theme.intensity}
            blending={AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* A tighter, fainter companion for depth. */}
      <group ref={inner} rotation={[0, 0, 0.14]}>
        <mesh
          geometry={geometries.inner}
          rotation={[Math.PI / 2 - 0.12, 0, 0]}
          position={[0, -0.3, 0]}
        >
          <meshBasicMaterial
            color={theme.color}
            transparent
            opacity={0.4 * theme.intensity}
            blending={AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>
    </>
  );
}

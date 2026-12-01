'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Box3, Group, MathUtils, Vector3 } from 'three';

/**
 * A real garment model.
 *
 * Nothing renders this yet — no GLB has been produced for CAELENS. It exists
 * because the rest of the scene was built around the idea that the garment is
 * swappable, and the alternative is discovering at asset-delivery time that
 * the scene assumed a flat plane everywhere.
 *
 * PRD §10.3 asks every model to share a coordinate system, origin and scale.
 * This normalises anyway: a model is measured and fitted to the hero's slot
 * on load, so one supplier's export being ten times the size of another's is
 * a non-event rather than a hero full of trouser leg.
 */
export function GarmentModel({
  url,
  /** Target height in world units; the model is scaled to match. */
  height = 3.2,
  float = true,
}: {
  url: string;
  height?: number;
  float?: boolean;
}) {
  const group = useRef<Group>(null);
  const { scene } = useGLTF(url);

  // Clone, so two heroes on one page — or a crossfade between campaigns in
  // M5 — never share and mutate the same object graph.
  const model = useMemo(() => scene.clone(true), [scene]);

  // Measure, centre and scale to the slot.
  const fit = useMemo(() => {
    const box = new Box3().setFromObject(model);
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    const scale = size.y > 0 ? height / size.y : 1;

    return { scale, offset: centre.multiplyScalar(-scale) };
  }, [model, height]);

  useEffect(() => {
    return () => {
      // Drei caches the parsed GLTF, so the source scene is left alone; this
      // releases the clone's own geometry and materials.
      model.traverse((child) => {
        const mesh = child as { geometry?: { dispose(): void }; material?: unknown };
        mesh.geometry?.dispose();

        const material = mesh.material;
        if (Array.isArray(material)) {
          material.forEach((entry) => (entry as { dispose(): void }).dispose());
        } else if (material && typeof (material as { dispose?: unknown }).dispose === 'function') {
          (material as { dispose(): void }).dispose();
        }
      });
    };
  }, [model]);

  useFrame((state, delta) => {
    const node = group.current;
    if (!node || !float) return;

    const elapsed = state.clock.elapsedTime;
    node.position.y = MathUtils.damp(node.position.y, Math.sin(elapsed * 0.55) * 0.085, 3, delta);
    node.rotation.y = MathUtils.damp(node.rotation.y, Math.sin(elapsed * 0.22) * 0.09, 2, delta);
  });

  return (
    <group ref={group} renderOrder={0}>
      <primitive object={model} scale={fit.scale} position={fit.offset} />
    </group>
  );
}

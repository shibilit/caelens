'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { DoubleSide, Group, MathUtils, SRGBColorSpace, TextureLoader, type Texture } from 'three';

import { heroPointer } from '@/three/performance/pointer';

/**
 * The garment, as a cutout standing in the scene.
 *
 * Until a GLB exists this is what the hero shows, and it is deliberately not
 * a compromise: the image is a photograph, so it is rendered unlit rather
 * than re-lit by the scene — relighting an already-lit photograph is what
 * makes composites look fake.
 *
 * What makes it read as 3D is everything around it. It sits at a real depth,
 * so the orbit rings pass behind it on the far side; the camera parallax
 * moves it against the backdrop; and it tilts a few degrees towards the
 * pointer, like a card held up to the light.
 *
 * Depth is the subtle part. The material writes depth and draws first, so the
 * rings — which test depth but do not write it — are correctly hidden where
 * the garment is in front of them.
 */
export function GarmentPlane({
  url,
  /** Height in world units. Width follows the image's aspect ratio. */
  height = 3.2,
  float = true,
  tilt = 1,
}: {
  url: string;
  height?: number;
  float?: boolean;
  tilt?: number;
}) {
  const group = useRef<Group>(null);
  const { gl } = useThree();
  const [texture, setTexture] = useState<Texture | null>(null);

  // Loaded imperatively rather than through a suspense hook: a texture that
  // fails should leave an empty scene over the backdrop, not throw away the
  // whole canvas. Textures are not garbage collected either, so the cleanup
  // matters — without it every campaign change in M5 would leak a
  // full-resolution image into GPU memory.
  useEffect(() => {
    let cancelled = false;
    let loaded: Texture | null = null;

    new TextureLoader().load(
      url,
      (result) => {
        if (cancelled) {
          result.dispose();
          return;
        }

        result.colorSpace = SRGBColorSpace;
        result.anisotropy = gl.capabilities.getMaxAnisotropy();
        loaded = result;
        setTexture(result);
      },
      undefined,
      () => {
        // The static poster is still underneath, so a failure here is quiet.
      },
    );

    return () => {
      cancelled = true;
      loaded?.dispose();
      setTexture(null);
    };
  }, [url, gl]);

  useFrame((state, delta) => {
    const node = group.current;
    if (!node) return;

    const elapsed = state.clock.elapsedTime;

    // A slow rise and fall, and a touch of sway, so it reads as hanging
    // rather than pinned.
    const targetY = float ? Math.sin(elapsed * 0.55) * 0.085 : 0;
    const targetRoll = float ? Math.sin(elapsed * 0.4) * 0.012 : 0;

    node.position.y = MathUtils.damp(node.position.y, targetY, 3, delta);
    node.rotation.z = MathUtils.damp(node.rotation.z, targetRoll, 3, delta);

    // Tilt towards the pointer. Counter-rotating against the camera's own
    // parallax is what sells the depth.
    node.rotation.y = MathUtils.damp(node.rotation.y, heroPointer.x * 0.12 * tilt, 2.6, delta);
    node.rotation.x = MathUtils.damp(node.rotation.x, -heroPointer.y * 0.07 * tilt, 2.6, delta);
  });

  if (!texture) return null;

  const image = texture.image as { width?: number; height?: number } | undefined;
  const aspect = image?.width && image.height ? image.width / image.height : 1.1;

  return (
    <group ref={group}>
      <mesh renderOrder={0}>
        <planeGeometry args={[height * aspect, height]} />
        <meshBasicMaterial
          map={texture}
          transparent
          // Writes depth so the far half of each ring is hidden behind it.
          depthWrite
          side={DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

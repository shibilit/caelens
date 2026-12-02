'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import {
  CanvasTexture,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
} from 'three';

import { heroPointer } from '@/three/performance/pointer';

/**
 * A soft elliptical alpha mask, matching the CSS one the poster uses.
 *
 * Drawn once into a small canvas and shared by every plane that needs it:
 * it is a gradient, so 256 pixels square is already more resolution than
 * the eye can find, and building one per garment would allocate a texture
 * on every campaign change.
 */
let softEdgeMask: Texture | null = null;

function getSoftEdgeMask(): Texture {
  if (softEdgeMask) return softEdgeMask;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext('2d');

  if (context) {
    // Matches SOFT_EDGE_MASK in hero-garment.tsx: solid through the middle,
    // gone by the edge of the frame, so a photograph that is not a cutout
    // dissolves into the backdrop instead of ending at a rectangle.
    const gradient = context.createRadialGradient(
      size / 2,
      size * 0.49,
      0,
      size / 2,
      size * 0.49,
      size * 0.43,
    );

    gradient.addColorStop(0.34, '#ffffff');
    gradient.addColorStop(0.7, '#808080');
    gradient.addColorStop(0.96, '#000000');
    gradient.addColorStop(1, '#000000');

    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }

  softEdgeMask = new CanvasTexture(canvas);
  return softEdgeMask;
}

/**
 * The garment, as a cutout standing in the scene.
 *
 * The image is a photograph, so it is rendered unlit rather than re-lit by
 * the scene — relighting an already-lit photograph is what makes composites
 * look fake.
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
  /** Soften the frame of a shot that is not a transparent cutout. */
  maskEdges = false,
  /** Faded in and out by the transition controller. */
  targetOpacity = 1,
  /** Depth offset. The controller pushes an outgoing garment backwards. */
  targetZ = 0,
  /** Scale multiplier, so a garment can grow slightly as it arrives. */
  targetScale = 1,
  /** Called once the texture is decoded and the garment can be shown. */
  onReady,
}: {
  url: string;
  height?: number;
  float?: boolean;
  tilt?: number;
  maskEdges?: boolean;
  targetOpacity?: number;
  targetZ?: number;
  targetScale?: number;
  onReady?: () => void;
}) {
  const group = useRef<Group>(null);
  const mesh = useRef<Mesh>(null);
  const { gl } = useThree();
  const [texture, setTexture] = useState<Texture | null>(null);

  // Loaded imperatively rather than through a suspense hook: a texture that
  // fails should leave an empty scene over the backdrop, not throw away the
  // whole canvas. Textures are not garbage collected either, so the cleanup
  // matters — without it every campaign change would leak a full-resolution
  // image into GPU memory.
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
        onReady?.();
      },
      undefined,
      () => {
        // The static poster is still underneath, so a failure here is quiet.
        // Report ready anyway, or a transition would wait forever on an
        // image that is never going to arrive.
        onReady?.();
      },
    );

    return () => {
      cancelled = true;
      loaded?.dispose();
      setTexture(null);
    };
    // `onReady` is deliberately excluded: it is a callback the parent
    // recreates every render, and depending on it would reload the texture
    // on every frame of the transition it is driving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, gl]);

  useFrame((state, delta) => {
    const node = group.current;
    if (!node) return;

    const elapsed = state.clock.elapsedTime;

    // A slow rise and fall, and a touch of sway, so it reads as hanging
    // rather than pinned.
    const floatY = float ? Math.sin(elapsed * 0.55) * 0.085 : 0;
    const floatRoll = float ? Math.sin(elapsed * 0.4) * 0.012 : 0;

    node.position.y = MathUtils.damp(node.position.y, floatY, 3, delta);
    node.position.z = MathUtils.damp(node.position.z, targetZ, 4, delta);
    node.rotation.z = MathUtils.damp(node.rotation.z, floatRoll, 3, delta);

    // Tilt towards the pointer. Counter-rotating against the camera's own
    // parallax is what sells the depth.
    node.rotation.y = MathUtils.damp(node.rotation.y, heroPointer.x * 0.12 * tilt, 2.6, delta);
    node.rotation.x = MathUtils.damp(node.rotation.x, -heroPointer.y * 0.07 * tilt, 2.6, delta);

    const scale = MathUtils.damp(node.scale.x, targetScale, 4, delta);
    node.scale.setScalar(scale);

    const material = mesh.current?.material as MeshBasicMaterial | undefined;
    if (material) {
      material.opacity = MathUtils.damp(material.opacity, targetOpacity, 4.5, delta);
    }
  });

  if (!texture) return null;

  const image = texture.image as { width?: number; height?: number } | undefined;
  const aspect = image?.width && image.height ? image.width / image.height : 1.1;

  return (
    <group ref={group}>
      <mesh ref={mesh} renderOrder={0}>
        <planeGeometry args={[height * aspect, height]} />
        <meshBasicMaterial
          map={texture}
          // A shot that is not a cutout would otherwise end at a hard
          // rectangle in the middle of the room.
          alphaMap={maskEdges ? getSoftEdgeMask() : null}
          transparent
          // Starts invisible so an arriving garment fades in rather than
          // popping; the frame loop raises it to targetOpacity.
          opacity={0}
          // Writes depth so the far half of each ring is hidden behind it —
          // except where the mask has made the plane see-through, which
          // would otherwise punch a hole in the rings.
          depthWrite={!maskEdges}
          side={DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

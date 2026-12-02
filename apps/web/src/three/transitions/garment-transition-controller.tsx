'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { GarmentPlane } from '@/three/garments/garment-plane';

export interface GarmentSpec {
  /** Identity of the garment. A change here starts a transition. */
  key: string;
  imageUrl: string;
  scalePercent: number;
  /** Soften the frame of a shot that is not a transparent cutout. */
  maskEdges: boolean;
}

type Role = 'current' | 'incoming' | 'outgoing';

interface Layer {
  /** Unique per mount, so React never reuses a plane across garments. */
  id: string;
  spec: GarmentSpec;
  role: Role;
}

/** How long the outgoing garment lingers after the new one is ready. */
const EXIT_MS = 1100;

/**
 * Swaps the garment without the scene noticing.
 *
 * PRD §9.4 and §22.4: the new garment is loaded *before* the old one leaves,
 * so the hero is never empty mid-change. The incoming plane mounts hidden and
 * starts decoding; only when its texture is ready does the outgoing one begin
 * to move back and fade. The rings, lights and camera are siblings of this
 * component and are untouched throughout — they keep turning across the cut,
 * which is what makes it read as one continuous scene rather than two slides.
 *
 * Two planes exist at once for about a second. That is the cost of never
 * showing a gap, and it is why the outgoing layer is unmounted — and its
 * texture disposed — the moment the exit finishes.
 */
export function GarmentTransitionController({
  garment,
  height,
}: {
  garment: GarmentSpec;
  height: number;
}) {
  const [layers, setLayers] = useState<Layer[]>([
    { id: `${garment.key}-0`, spec: garment, role: 'current' },
  ]);

  // Counts mounts so two visits to the same campaign still get distinct keys.
  const mountCount = useRef(0);
  const exitTimer = useRef<number | null>(null);

  useEffect(() => {
    setLayers((previous) => {
      const showing = previous.find((layer) => layer.role !== 'outgoing');
      if (showing?.spec.key === garment.key) return previous;

      // Anything already on its way out is replaced rather than queued: a
      // visitor clicking through the rail quickly should land on the last
      // thing they chose, not watch a backlog play out.
      mountCount.current += 1;

      return [
        ...previous
          .filter((layer) => layer.role !== 'outgoing')
          .map((layer) => ({ ...layer, role: 'outgoing' as const })),
        { id: `${garment.key}-${mountCount.current}`, spec: garment, role: 'incoming' as const },
      ];
    });
  }, [garment]);

  // Promotes the incoming layer once its texture has decoded, and schedules
  // the outgoing one for removal.
  const onIncomingReady = useCallback((id: string) => {
    setLayers((previous) =>
      previous.map((layer) =>
        layer.id === id && layer.role === 'incoming' ? { ...layer, role: 'current' } : layer,
      ),
    );

    if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);

    exitTimer.current = window.setTimeout(() => {
      setLayers((previous) => previous.filter((layer) => layer.role !== 'outgoing'));
      exitTimer.current = null;
    }, EXIT_MS);
  }, []);

  useEffect(
    () => () => {
      if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    },
    [],
  );

  return (
    <>
      {layers.map((layer) => {
        const scale = Math.min(200, Math.max(40, layer.spec.scalePercent)) / 100;

        return (
          <GarmentPlane
            key={layer.id}
            url={layer.spec.imageUrl}
            height={height * scale}
            maskEdges={layer.spec.maskEdges}
            // Hidden until decoded, then full; an exiting garment fades out.
            targetOpacity={layer.role === 'current' ? 1 : 0}
            // The old one recedes; the new one waits slightly forward while
            // it decodes, then settles back into place as it fades in — the
            // "slight upward movement and scale transition" of PRD §9.5.
            targetZ={layer.role === 'outgoing' ? -1.4 : layer.role === 'incoming' ? 0.7 : 0}
            targetScale={layer.role === 'outgoing' ? 0.94 : layer.role === 'incoming' ? 0.96 : 1}
            onReady={layer.role === 'incoming' ? () => onIncomingReady(layer.id) : undefined}
          />
        );
      })}
    </>
  );
}

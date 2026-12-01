'use client';

import { useEffect } from 'react';

/**
 * Where the pointer is, in -1..1 across the viewport.
 *
 * The hero canvas is `pointer-events: none` so the buttons and links on top
 * of it stay clickable, which means React Three Fiber's own pointer never
 * updates — it is fed by events on the canvas. Tracking the window instead
 * keeps the parallax working without making the canvas swallow clicks.
 *
 * Module-level and mutable on purpose: this is read inside a render loop
 * sixty times a second, and routing it through React state would re-render
 * the tree on every mouse move.
 */
export const heroPointer = { x: 0, y: 0 };

/** Attaches the single window listener that keeps `heroPointer` current. */
export function usePointerTracker(enabled = true): void {
  useEffect(() => {
    if (!enabled) {
      heroPointer.x = 0;
      heroPointer.y = 0;
      return;
    }

    const onMove = (event: PointerEvent) => {
      heroPointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      // Screen y grows downward; world y grows upward.
      heroPointer.y = -((event.clientY / window.innerHeight) * 2 - 1);
    };

    // Returning to centre when the pointer leaves avoids the scene being
    // stuck at an angle after the cursor goes to another window.
    const onLeave = () => {
      heroPointer.x = 0;
      heroPointer.y = 0;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);

    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, [enabled]);
}

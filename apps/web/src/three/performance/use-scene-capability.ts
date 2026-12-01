'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

import { detectCapability, NO_3D, shouldRender3D, type SceneCapability } from './capability';

/**
 * Capability is a browser fact, not React state.
 *
 * `useSyncExternalStore` is the right shape for it: the server snapshot is
 * always "no 3D", so the markup React sends and the markup it hydrates match,
 * and the client reads the real answer immediately afterwards without a
 * setState-inside-an-effect round trip.
 */
let cached: SceneCapability | null = null;
const listeners = new Set<() => void>();
let queries: MediaQueryList[] = [];

function sameCapability(a: SceneCapability, b: SceneCapability): boolean {
  return (
    a.webgl === b.webgl &&
    a.reducedMotion === b.reducedMotion &&
    a.lowPower === b.lowPower &&
    a.saveData === b.saveData
  );
}

function refresh(): void {
  const next = detectCapability();
  // Only replace the cached object when something actually changed: the
  // snapshot has to be referentially stable or React re-renders forever.
  if (cached && sameCapability(cached, next)) return;

  cached = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  if (listeners.size === 1 && typeof window !== 'undefined') {
    // Re-check when the visitor changes their motion preference, or resizes
    // across the breakpoint, rather than leaving a scene running that they
    // have just asked to stop.
    queries = [
      window.matchMedia('(prefers-reduced-motion: reduce)'),
      window.matchMedia('(max-width: 1023px)'),
    ];
    queries.forEach((query) => query.addEventListener('change', refresh));
  }

  return () => {
    listeners.delete(listener);

    if (listeners.size === 0) {
      queries.forEach((query) => query.removeEventListener('change', refresh));
      queries = [];
    }
  };
}

function getSnapshot(): SceneCapability {
  cached ??= detectCapability();
  return cached;
}

function getServerSnapshot(): SceneCapability {
  return NO_3D;
}

export function useSceneCapability(): { capability: SceneCapability; render3D: boolean } {
  const capability = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { capability, render3D: shouldRender3D(capability) };
}

/**
 * True while the element is on screen.
 *
 * The hero canvas stops rendering when it scrolls away: an idle GPU loop
 * behind three screens of product grid is pure battery drain.
 */
export function useIsVisible(ref: React.RefObject<HTMLElement | null>, rootMargin = '200px') {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting ?? true),
      { rootMargin },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, rootMargin]);

  return visible;
}

'use client';

export interface SceneCapability {
  /** The browser can create a WebGL2 context. */
  webgl: boolean;
  /** The visitor has asked for less motion. */
  reducedMotion: boolean;
  /** Narrow screen, or a device reporting little memory or few cores. */
  lowPower: boolean;
  /** The visitor has asked the browser to save data. */
  saveData: boolean;
}

export const NO_3D: SceneCapability = {
  webgl: false,
  reducedMotion: false,
  lowPower: true,
  saveData: false,
};

/**
 * Whether the 3D hero should run at all.
 *
 * Four independent reasons to fall back to the static poster, checked once on
 * the client. The 3D scene is decoration: the storefront must be complete
 * without it, and nothing here is allowed to gate content.
 */
export function detectCapability(): SceneCapability {
  if (typeof window === 'undefined') return NO_3D;

  return {
    webgl: hasWebGl(),
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    lowPower: isLowPower(),
    saveData: hasSaveData(),
  };
}

export function shouldRender3D(capability: SceneCapability): boolean {
  return (
    capability.webgl && !capability.reducedMotion && !capability.lowPower && !capability.saveData
  );
}

/**
 * Creates a throwaway context to see whether WebGL2 is really available.
 *
 * Testing for the constructor is not enough: a browser can expose the API and
 * still fail to create a context on a blocklisted driver, and that failure
 * would otherwise surface as a blank hero.
 */
function hasWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');

    if (!context) return false;

    // Release it immediately; the real canvas creates its own.
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function isLowPower(): boolean {
  // Phones get the poster. Two garment models and a lit scene on a mid-range
  // handset costs battery and frame rate for decoration.
  if (window.matchMedia('(max-width: 1023px)').matches) return true;

  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (typeof memory === 'number' && memory > 0 && memory < 4) return true;

  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency < 4) {
    return true;
  }

  return false;
}

function hasSaveData(): boolean {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;

  if (!connection) return false;
  if (connection.saveData) return true;

  return connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g';
}

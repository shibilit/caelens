import type { ReactNode } from 'react';

/**
 * Remounts when the visitor moves between pages, so each one fades in. CSS,
 * so it costs no JavaScript and the reduced-motion rule covers it. Opacity
 * only, and filled backwards only: a transform, or an animation still held
 * after it ends, would trap the fixed panels inside beneath the header.
 */
export default function StoreTemplate({ children }: { children: ReactNode }) {
  return <div className="animate-[page-in_600ms_ease-out_backwards]">{children}</div>;
}

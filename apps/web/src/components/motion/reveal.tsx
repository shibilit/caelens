'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Brings a block into view as it is scrolled to (GSAP + ScrollTrigger).
 *
 * The markup is visible from the server, and only what is still below the
 * fold is hidden and revealed — so nothing flashes, nothing moves in the
 * layout, and the page reads the same without JavaScript or with reduced
 * motion. GSAP is loaded only when there is something to reveal.
 *
 * - `up`: the block rises and fades in.
 * - `stagger`: the same, one child after another (grids).
 * - `image`: the frame opens while the picture inside settles.
 */
export function Reveal({
  children,
  variant = 'up',
  className,
}: {
  children: ReactNode;
  variant?: 'up' | 'stagger' | 'image';
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (element.getBoundingClientRect().top < window.innerHeight * 0.9) return;

    let cancelled = false;
    let revert: (() => void) | undefined;

    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(
      ([{ gsap }, { ScrollTrigger }]) => {
        if (cancelled) return;
        gsap.registerPlugin(ScrollTrigger);

        const context = gsap.context(() => {
          const scrollTrigger = { trigger: element, start: 'top 88%', once: true };

          if (variant === 'image') {
            gsap.from(element, {
              clipPath: 'inset(14% 0% 0% 0%)',
              opacity: 0,
              duration: 1.2,
              ease: 'power3.out',
              clearProps: 'clipPath,opacity',
              scrollTrigger,
            });
            const pictures = element.querySelectorAll('img, svg');
            if (pictures.length > 0) {
              gsap.from(pictures, {
                scale: 1.12,
                duration: 1.6,
                ease: 'power3.out',
                clearProps: 'transform',
                scrollTrigger,
              });
            }
            return;
          }

          gsap.from(variant === 'stagger' ? element.querySelectorAll(':scope > * > *') : element, {
            opacity: 0,
            y: 28,
            duration: 0.9,
            stagger: 0.08,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
            scrollTrigger,
          });
        }, element);

        revert = () => context.revert();
      },
    );

    return () => {
      cancelled = true;
      revert?.();
    };
  }, [variant]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

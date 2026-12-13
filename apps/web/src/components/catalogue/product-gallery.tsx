'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';

import { cn } from '@/lib/utils';

export interface GalleryImage {
  id: string;
  url: string;
  alt: string;
}

/**
 * The photographs of one product.
 *
 * On a phone they are a row that is swiped, with the browser doing the
 * snapping. On a desk the thumbnails choose, and the large one crossfades.
 */
export function ProductGallery({ images }: { images: GalleryImage[] }) {
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLUListElement>(null);
  const active = images[index] ?? images[0]!;
  const many = images.length > 1;

  return (
    <div>
      {/* Phone and tablet. */}
      <div className="lg:hidden">
        <ul
          ref={track}
          onScroll={() => {
            const element = track.current;
            if (element) setIndex(Math.round(element.scrollLeft / element.clientWidth));
          }}
          aria-label="Product photographs"
          className="flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto [&::-webkit-scrollbar]:hidden"
        >
          {images.map((image, position) => (
            <li
              key={image.id}
              className="bg-caelens-surface relative aspect-[4/5] w-full shrink-0 snap-center"
            >
              <Image
                src={image.url}
                alt={image.alt}
                fill
                priority={position === 0}
                sizes="(max-width: 1024px) 100vw, 1px"
                className="object-cover"
              />
            </li>
          ))}
        </ul>

        {many && (
          <p
            className="text-caelens-muted mt-3 text-center text-xs tabular-nums"
            aria-live="polite"
          >
            {index + 1} / {images.length}
          </p>
        )}
      </div>

      {/* Desk. */}
      <div className="hidden gap-3 lg:flex">
        {many && (
          <ul className="flex w-20 shrink-0 flex-col gap-3">
            {images.map((image, position) => (
              <li key={image.id}>
                <button
                  type="button"
                  onClick={() => setIndex(position)}
                  aria-label={`Show photograph ${position + 1} of ${images.length}`}
                  aria-current={position === index}
                  className={cn(
                    'bg-caelens-surface relative block aspect-[4/5] w-full border transition-colors',
                    position === index ? 'border-caelens-ink' : 'border-transparent',
                  )}
                >
                  <Image src={image.url} alt="" fill sizes="80px" className="object-cover" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="bg-caelens-surface relative aspect-[4/5] min-w-0 flex-1 overflow-hidden">
          <AnimatePresence initial={false}>
            <m.div
              key={active.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0"
            >
              <Image
                src={active.url}
                alt={active.alt}
                fill
                priority
                sizes="(max-width: 1024px) 1px, 55vw"
                className="object-cover"
              />
            </m.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

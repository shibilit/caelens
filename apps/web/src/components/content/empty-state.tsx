import Image from 'next/image';
import type { ReactNode } from 'react';

/** For a page or panel with nothing in it yet: a photograph, a line, a way on. */
export function EmptyState({
  image,
  message,
  children,
}: {
  /** A file name from public/images/placeholder, without the extension. */
  image: string;
  message: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div className="bg-caelens-surface relative aspect-[4/5] w-full max-w-[16rem]">
        <Image
          src={`/images/placeholder/${image}.jpg`}
          alt=""
          fill
          sizes="256px"
          className="object-cover"
        />
      </div>
      <p className="text-caelens-muted text-sm">{message}</p>
      {children}
    </div>
  );
}

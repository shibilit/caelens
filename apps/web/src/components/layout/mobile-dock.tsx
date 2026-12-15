'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Compass, House, LayoutGrid, Shirt, Sparkles, type LucideIcon } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

interface Item {
  label: string;
  href: string;
  Icon: LucideIcon;
  /** Whether this is the page being looked at. */
  isHere: (pathname: string, newest: boolean) => boolean;
}

const ITEMS: Item[] = [
  { label: 'Home', href: '/', Icon: House, isHere: (path) => path === '/' },
  {
    label: 'Shop',
    href: '/shop',
    Icon: Shirt,
    isHere: (path, newest) => path === '/shop' && !newest,
  },
  {
    label: 'Collections',
    href: '/collections',
    Icon: LayoutGrid,
    isHere: (path) => path.startsWith('/collections'),
  },
  {
    label: 'New',
    href: '/shop?sort=newest',
    Icon: Sparkles,
    isHere: (path, newest) => path === '/shop' && newest,
  },
];

/** Pages where a bar over the bottom of the screen would be in the way. */
const HIDDEN_ON = ['/checkout'];

/** Near the top of a page the bar is always whole. */
const ALWAYS_OPEN_ABOVE = 80;
/** How far a scroll must go before the bar reacts, so a nudge does nothing. */
const SCROLL_STEP = 8;

function Dock() {
  const pathname = usePathname();
  const newest = useSearchParams().get('sort') === 'newest';
  const [compact, setCompact] = useState(false);
  const [shownOn, setShownOn] = useState(pathname);

  // A new page starts at the top, with the whole bar.
  if (shownOn !== pathname) {
    setShownOn(pathname);
    setCompact(false);
  }

  // Scrolling down shrinks it out of the way; scrolling back up brings it back.
  useEffect(() => {
    let last = window.scrollY;

    const onScroll = () => {
      const y = window.scrollY;

      if (y < ALWAYS_OPEN_ABOVE) setCompact(false);
      else if (y - last > SCROLL_STEP) setCompact(true);
      else if (last - y > SCROLL_STEP) setCompact(false);

      if (Math.abs(y - last) > SCROLL_STEP) last = y;
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (HIDDEN_ON.some((path) => pathname.startsWith(path))) return null;

  const current = ITEMS.find((item) => item.isHere(pathname, newest));
  // On a page that is none of the four, a compass says "navigate".
  const CurrentIcon = current?.Icon ?? Compass;

  return (
    <>
      {/* Room at the end of the page, so the bar never sits on the last lines. */}
      <div aria-hidden className="h-20 lg:hidden" />

      <nav
        aria-label="Quick menu"
        // The strip is only as wide as what is in it, so the page stays touchable around it.
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        {/*
          Corners are written in pixels: the theme sets every named corner size to 0.
          One white shape that changes size, so the card visibly folds into the
          round button and opens out of it again. Its width, height, corners and
          left edge all move together; what is written on it fades either side.
        */}
        <div
          className={cn(
            'bg-caelens-bg border-caelens-line pointer-events-auto relative overflow-hidden border shadow-[0_8px_24px_rgba(0,0,0,0.08)]',
            'transition-[width,height,margin-left,border-radius] duration-[900ms] ease-[cubic-bezier(0.4,0,0.2,1)]',
            compact
              ? 'ml-0 size-11 rounded-full'
              : 'ml-[max(0px,calc((100%-19rem)/2))] h-[52px] w-[min(100%,19rem)] rounded-[18px]',
          )}
        >
          <ul
            // `inert` takes the links out of reach while the card is folded.
            inert={compact}
            className={cn(
              'absolute inset-0 grid grid-cols-4 items-center px-1 transition-opacity ease-out',
              compact ? 'opacity-0 duration-300' : 'opacity-100 delay-500 duration-500',
            )}
          >
            {ITEMS.map(({ label, href, Icon, isHere }) => {
              const here = isHere(pathname, newest);

              return (
                <li key={label}>
                  <Link
                    href={href}
                    aria-current={here ? 'page' : undefined}
                    className={cn(
                      'flex min-h-10 flex-col items-center justify-center gap-px text-[10px] leading-tight tracking-wide transition-colors',
                      here ? 'text-caelens-ink' : 'text-caelens-muted',
                    )}
                  >
                    <Icon className="size-[18px]" strokeWidth={1.3} aria-hidden />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            inert={!compact}
            onClick={() => setCompact(false)}
            aria-label={`Show menu${current ? `, you are on ${current.label}` : ''}`}
            className={cn(
              'absolute inset-0 flex items-center justify-center transition-opacity ease-out',
              compact
                ? 'opacity-100 delay-500 duration-500'
                : 'pointer-events-none opacity-0 duration-300',
            )}
          >
            <CurrentIcon className="size-[18px]" strokeWidth={1.3} aria-hidden />
          </button>
        </div>
      </nav>
    </>
  );
}

/**
 * The phone's menu: a small white card floating at the bottom of the screen.
 * It shrinks to a round button on the left while the page is scrolled down.
 * Only Home, Shop, Collections and New are here; the bag, account and search
 * stay in the header, and the rest of the pages are in the footer.
 */
export function MobileDock() {
  // useSearchParams needs a boundary so the pages around it can still be built ahead.
  return (
    <Suspense fallback={null}>
      <Dock />
    </Suspense>
  );
}

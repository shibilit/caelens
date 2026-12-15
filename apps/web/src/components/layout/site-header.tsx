'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';

import { CartCount } from '@/features/cart/components/cart-count';
import { useCart } from '@/features/cart/store';
import { SearchPanel } from '@/features/catalogue/components/search-panel';
import { WishlistLink } from '@/features/wishlist/components/wishlist-link';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { label: 'Shop', href: '/shop' },
  { label: 'Collections', href: '/collections' },
  { label: 'New Arrivals', href: '/shop?sort=newest' },
  { label: 'About', href: '/about' },
];

const MENU_LINKS = [
  { label: 'Lookbook', href: '/lookbook' },
  { label: 'Wishlist', href: '/wishlist' },
  { label: 'Your account', href: '/account' },
  { label: 'Track order', href: '/track-order' },
];

const ICON_BUTTON =
  'relative flex size-9 items-center justify-center transition-opacity hover:opacity-60';

type Panel = 'menu' | 'search' | null;

/** The line in the black strip, a link when the owner gave it one. */
function AnnouncementText({
  announcement,
}: {
  announcement: { text: string; href: string | null };
}) {
  const { text, href } = announcement;

  if (!href) return <span className="truncate">{text}</span>;

  const className = 'truncate underline-offset-4 hover:underline';

  // A page on this shop keeps the visitor here; anything else opens apart.
  return href.startsWith('/') ? (
    <Link href={href} className={className}>
      {text}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {text}
    </a>
  );
}

export function SiteHeader({
  announcement,
  categories,
}: {
  announcement: { text: string; href: string | null };
  categories: Array<{ name: string; slug: string }>;
}) {
  const pathname = usePathname();
  const openBag = useCart((state) => state.open);
  const [scrolled, setScrolled] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [openedOn, setOpenedOn] = useState(pathname);
  const closeRef = useRef<HTMLButtonElement>(null);

  // A panel never outlives the page it was opened on.
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setPanel(null);
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close on Escape, and stop the page scrolling behind the menu.
  useEffect(() => {
    if (!panel) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanel(null);
    };

    if (panel === 'menu') {
      document.body.style.overflow = 'hidden';
      closeRef.current?.focus();
    }
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [panel]);

  return (
    <>
      <header
        className={cn(
          'bg-caelens-bg fixed inset-x-0 top-0 z-50 border-b transition-[transform,border-color] duration-500 ease-out',
          // Scrolling slides the announcement away and keeps the navigation.
          scrolled ? 'border-caelens-line -translate-y-8' : 'border-transparent',
        )}
      >
        <p className="bg-caelens-ink text-caelens-light eyebrow flex h-8 items-center justify-center truncate px-4 !text-[10px]">
          <AnnouncementText announcement={announcement} />
        </p>

        <div className="mx-auto grid h-16 w-full max-w-[1600px] grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 lg:h-19 lg:px-12">
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setPanel('menu')}
              aria-label="Open menu"
              aria-expanded={panel === 'menu'}
              className={cn(ICON_BUTTON, 'lg:hidden')}
            >
              <Menu className="size-5" strokeWidth={1.3} />
            </button>
            <button
              type="button"
              onClick={() => setPanel(panel === 'search' ? null : 'search')}
              aria-label="Search products"
              aria-expanded={panel === 'search'}
              className={cn(ICON_BUTTON, 'lg:hidden')}
            >
              <Search className="size-[18px]" strokeWidth={1.3} />
            </button>

            <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex xl:gap-9">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={pathname === item.href ? 'page' : undefined}
                  className="eyebrow link-line whitespace-nowrap"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <Link
            href="/"
            className="font-display pl-[0.34em] text-lg font-normal tracking-[0.34em] transition-opacity hover:opacity-60 lg:text-[22px]"
          >
            CAELENS
            <sup className="ml-[-0.2em] align-super text-[8px] tracking-normal">®</sup>
          </Link>

          <div className="flex items-center justify-end lg:gap-2">
            <button
              type="button"
              onClick={() => setPanel(panel === 'search' ? null : 'search')}
              aria-label="Search products"
              aria-expanded={panel === 'search'}
              className={cn(ICON_BUTTON, 'hidden lg:flex')}
            >
              <Search className="size-[18px]" strokeWidth={1.3} />
            </button>
            <Link href="/account" aria-label="Your account" className={ICON_BUTTON}>
              <User className="size-[18px]" strokeWidth={1.3} />
            </Link>
            <WishlistLink />
            <button
              type="button"
              onClick={openBag}
              aria-label="Open your bag"
              className={ICON_BUTTON}
            >
              <ShoppingBag className="size-[18px]" strokeWidth={1.3} />
              <CartCount />
            </button>
          </div>
        </div>

        <AnimatePresence>
          {panel === 'search' && (
            <m.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="bg-caelens-bg border-caelens-line absolute inset-x-0 top-full border-y"
            >
              <SearchPanel onClose={() => setPanel(null)} />
            </m.div>
          )}
        </AnimatePresence>
      </header>

      {/* Outside the header: its transform would otherwise trap a fixed panel. */}
      <AnimatePresence>
        {panel === 'menu' && (
          <m.div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            className="bg-caelens-bg fixed inset-0 z-[70] flex flex-col overflow-y-auto lg:hidden"
          >
            <div className="flex h-16 items-center px-3">
              <button
                ref={closeRef}
                type="button"
                onClick={() => setPanel(null)}
                aria-label="Close menu"
                className={ICON_BUTTON}
              >
                <X className="size-5" strokeWidth={1.3} />
              </button>
            </div>

            <nav aria-label="Menu" className="px-6 pt-4 pb-10">
              <ul>
                {[{ label: 'Home', href: '/' }, ...NAV_ITEMS].map((item, index) => (
                  <m.li
                    key={item.label}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.12 + index * 0.05 }}
                  >
                    <Link
                      href={item.href}
                      onClick={() => setPanel(null)}
                      className="font-display block py-2.5 text-3xl font-light"
                    >
                      {item.label}
                    </Link>
                  </m.li>
                ))}
              </ul>

              {categories.length > 0 && (
                <ul className="border-caelens-line mt-8 grid grid-cols-2 gap-x-4 border-t pt-6">
                  {categories.map((category) => (
                    <li key={category.slug}>
                      <Link
                        href={`/collections/${category.slug}`}
                        onClick={() => setPanel(null)}
                        className="eyebrow block py-3"
                      >
                        {category.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              <ul className="border-caelens-line mt-6 border-t pt-4">
                {MENU_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setPanel(null)}
                      className="text-caelens-muted block py-2.5 text-sm"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            {/* In the middle of the space left under the links, or just under them if they fill it. */}
            <m.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5, duration: 0.6 }}
              className="mx-6 flex flex-1 flex-col items-center justify-center pt-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-center"
            >
              <p className="font-display text-sm tracking-[0.34em]">CAELENS</p>
              <p className="text-caelens-muted mt-2 text-xs tracking-wide">
                Designed for your story
              </p>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </>
  );
}

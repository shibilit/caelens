'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { CartCount } from '@/features/cart/components/cart-count';
import { useCart } from '@/features/cart/store';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  hasMenu?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Home', href: '/' },
  { label: 'Shop', href: '/shop', hasMenu: true },
  { label: 'Collections', href: '/collections', hasMenu: true },
  { label: 'New Arrivals', href: '/shop?sort=newest' },
  { label: 'About', href: '/about' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const openBag = useCart((state) => state.open);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // The header is cream-on-transparent, which only reads over the hero
  // photograph. Every other page has a light or plain background, so the bar
  // is solid there from the start rather than waiting for a scroll.
  const overlaysHero = pathname === '/';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close the drawer on Escape, and stop the page scrolling behind it.
  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header
      className={cn(
        // Always the coffee palette, framing the off-white pages between the
        // header and the footer. Transparent only while it floats over the
        // hero photograph, which is dark too.
        'theme-dark fixed inset-x-0 top-0 z-50 transition-all duration-500',
        scrolled || !overlaysHero
          ? 'bg-caelens-bg/95 py-3 backdrop-blur-xl'
          : 'bg-transparent py-5',
      )}
    >
      <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between px-6 lg:px-12">
        <Link
          href="/"
          className="text-xl font-semibold tracking-[0.18em] text-white transition-opacity hover:opacity-80"
        >
          CAELENS<sup className="ml-0.5 align-super text-[9px] tracking-normal">®</sup>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-9 lg:flex">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className={cn(
                'group relative flex items-center gap-1 text-sm transition-colors',
                isCurrent(pathname, item) ? 'text-white' : 'text-caelens-cream/70 hover:text-white',
              )}
            >
              {item.label}
              {item.hasMenu && <ChevronDown className="size-3.5 opacity-60" aria-hidden />}
              <span
                className={cn(
                  'bg-caelens-cream absolute -bottom-1.5 left-0 h-px transition-all duration-300',
                  isCurrent(pathname, item) ? 'w-5' : 'w-0 group-hover:w-5',
                )}
              />
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-5">
          <button
            type="button"
            aria-label="Search products"
            className="text-caelens-cream/80 transition-colors hover:text-white"
          >
            <Search className="size-[19px]" strokeWidth={1.6} />
          </button>

          <Link
            href="/account"
            aria-label="Your account"
            className="text-caelens-cream/80 transition-colors hover:text-white"
          >
            <User className="size-[19px]" strokeWidth={1.6} />
          </Link>

          <button
            type="button"
            onClick={openBag}
            aria-label="Open your bag"
            className="text-caelens-cream/80 relative transition-colors hover:text-white"
          >
            <ShoppingBag className="size-[19px]" strokeWidth={1.6} />
            <CartCount />
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            className="text-caelens-cream/80 transition-colors hover:text-white lg:hidden"
          >
            <Menu className="size-[21px]" strokeWidth={1.6} />
          </button>
        </div>
      </div>

      {/* Mobile drawer. */}
      {menuOpen && (
        <div className="bg-caelens-bg/97 fixed inset-0 z-50 backdrop-blur-xl lg:hidden">
          <div className="flex items-center justify-between px-6 py-5">
            <span className="text-xl font-semibold tracking-[0.18em] text-white">CAELENS</span>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
              className="text-caelens-cream/80 transition-colors hover:text-white"
            >
              <X className="size-6" strokeWidth={1.6} />
            </button>
          </div>

          <nav aria-label="Mobile" className="flex flex-col gap-1 px-6 pt-6">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="text-caelens-cream/85 border-b border-white/5 py-4 text-2xl font-medium transition-colors hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}

/** Underlines the nav item that matches the page being viewed. */
function isCurrent(pathname: string, item: NavItem): boolean {
  if (item.href === '/') return pathname === '/';
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { AdminNav } from '@/components/layout/admin-nav';

/**
 * The dashboard's menu on screens too narrow for the sidebar.
 *
 * The sidebar only fits from about 1000 pixels across. Below that, this puts
 * every page behind one button, so nothing in the dashboard is out of reach
 * on a phone, a tablet or a half-width window.
 */
export function AdminMenu() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openedOn, setOpenedOn] = useState(pathname);

  // Choosing a page, or going back, closes it.
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    // The page behind must not scroll while the menu is over it.
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open the dashboard menu"
        aria-expanded={open}
        aria-controls="admin-menu"
        className="text-caelens-muted -ml-2 flex size-10 shrink-0 items-center justify-center transition-colors hover:text-white lg:hidden"
      >
        <Menu className="size-5" strokeWidth={1.5} aria-hidden />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close the dashboard menu"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/40"
          />

          <aside
            id="admin-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Dashboard menu"
            className="bg-caelens-bg border-caelens-line absolute inset-y-0 left-0 w-72 max-w-[85%] animate-[admin-menu-in_0.25s_ease-out] overflow-y-auto border-r p-6"
          >
            <div className="flex items-start justify-between">
              <div>
                <Link href="/admin" className="text-lg font-semibold tracking-[0.18em] text-white">
                  CAELENS
                </Link>
                <p className="text-caelens-gold mt-1 text-[10px] tracking-[0.25em] uppercase">
                  Dashboard
                </p>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close the dashboard menu"
                className="text-caelens-muted -mt-1 -mr-2 flex size-10 items-center justify-center transition-colors hover:text-white"
              >
                <X className="size-5" strokeWidth={1.5} aria-hidden />
              </button>
            </div>

            <AdminNav />
          </aside>
        </div>
      )}
    </>
  );
}

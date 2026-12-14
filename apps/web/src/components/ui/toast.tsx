'use client';

import { AlertCircle } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { create } from 'zustand';

import { useFieldErrors } from '@/components/ui/field-errors';

/** Long enough to notice; the message also stays on the form. */
const SHOWN_FOR_MS = 2000;

interface ToastStore {
  message: string | null;
  /** Counts messages, so the same one twice restarts the clock. */
  serial: number;
}

const useToast = create<ToastStore>(() => ({ message: null, serial: 0 }));

export function showToast(message: string): void {
  useToast.setState((state) => ({ message, serial: state.serial + 1 }));
}

/** The one small notice at the top of the screen. Mounted once, in the layout. */
export function Toaster() {
  const { message, serial } = useToast();
  const pathname = usePathname();

  // Marks belong to the page they were made on.
  useEffect(() => useFieldErrors.getState().clear(), [pathname]);

  useEffect(() => {
    if (!message) return;

    const timer = setTimeout(() => useToast.setState({ message: null }), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [message, serial]);

  return (
    // Decorative to a screen reader: the form's own alert already says it.
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-4 z-[90] px-4">
      {message && (
        <p
          key={serial}
          data-toast
          className="bg-caelens-bg border-caelens-ink mx-auto flex w-fit max-w-md animate-[toast-in_0.25s_ease-out_both] items-start gap-3 border px-4 py-3 text-sm shadow-[0_12px_32px_rgba(0,0,0,0.12)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
          <span className="whitespace-pre-line">{message}</span>
        </p>
      )}
    </div>
  );
}

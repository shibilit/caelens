'use client';

import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { showToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

type Tone = 'error' | 'success' | 'info';

const TONES: Record<Tone, { wrapper: string; Icon: typeof Info }> = {
  error: { wrapper: 'border-red-400/30 bg-red-400/10 text-red-200', Icon: AlertCircle },
  success: {
    wrapper: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
    Icon: CheckCircle2,
  },
  info: { wrapper: 'border-caelens-line bg-white/5 text-caelens-cream/80', Icon: Info },
};

/**
 * Status message. Errors and successes are announced to assistive technology
 * as they appear, so a failed submit is not silent for screen-reader users.
 * An error also shows briefly at the top of the screen, where it cannot be
 * missed by somebody scrolled down at the button they just pressed.
 */
export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  const { wrapper, Icon } = TONES[tone];
  const body = useRef<HTMLDivElement>(null);
  const announced = useRef('');

  useEffect(() => {
    if (tone !== 'error') return;

    const text = body.current?.innerText.trim() ?? '';
    // Once per message, not once per re-render of the form around it.
    if (!text || text === announced.current) return;

    announced.current = text;
    showToast(text);
  });

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
        wrapper,
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div ref={body} className="min-w-0 whitespace-pre-line">
        {children}
      </div>
    </div>
  );
}

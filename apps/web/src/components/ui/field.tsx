'use client';

import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

import { cn } from '@/lib/utils';

interface FieldShellProps {
  label: string;
  hint?: string;
  error?: string;
  children: (ids: { inputId: string; describedBy?: string }) => ReactNode;
}

/**
 * Label, control, hint and error in one block.
 *
 * The shell owns the ids so the error and hint are always wired to the control
 * through aria-describedby — screen readers announce a validation failure
 * instead of leaving a field that is merely red.
 */
export function Field({ label, hint, error, children }: FieldShellProps) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="text-caelens-muted block text-xs tracking-wide">
        {label}
      </label>

      {children({ inputId, describedBy: describedBy || undefined })}

      {hint && !error && (
        <p id={hintId} className="text-caelens-muted text-xs">
          {hint}
        </p>
      )}

      {error && (
        <p id={errorId} className="text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClasses =
  'w-full rounded-xl border bg-white/[0.04] px-4 py-3 text-sm text-white placeholder:text-caelens-cream/30 transition-colors focus:outline-none focus:ring-2 focus:ring-caelens-gold/50';

type InputProps = InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

export function Input({ className, invalid, ...props }: InputProps) {
  return (
    <input
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        inputClasses,
        invalid ? 'border-red-400/60' : 'focus:border-caelens-gold/60 border-caelens-line',
        className,
      )}
    />
  );
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean };

/**
 * A native select, styled to match the inputs.
 *
 * Native on purpose: the dashboard is used on phones as often as on a desk,
 * and the platform picker beats anything hand-rolled there. `bg-caelens-bg`
 * on the options keeps them legible in the dark theme on the browsers that
 * let the page style them at all.
 */
export function Select({ className, invalid, children, ...props }: SelectProps) {
  return (
    <select
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        inputClasses,
        '[&>option]:bg-caelens-bg appearance-none pr-10 [&>option]:text-white',
        invalid ? 'border-red-400/60' : 'focus:border-caelens-gold/60 border-caelens-line',
        className,
      )}
    >
      {children}
    </select>
  );
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean };

export function Textarea({ className, invalid, ...props }: TextareaProps) {
  return (
    <textarea
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        inputClasses,
        'min-h-24 resize-y',
        invalid ? 'border-red-400/60' : 'focus:border-caelens-gold/60 border-caelens-line',
        className,
      )}
    />
  );
}

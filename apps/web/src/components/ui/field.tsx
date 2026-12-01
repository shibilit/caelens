'use client';

import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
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
      <label htmlFor={inputId} className="text-caelens-cream/70 block text-xs tracking-wide">
        {label}
      </label>

      {children({ inputId, describedBy: describedBy || undefined })}

      {hint && !error && (
        <p id={hintId} className="text-caelens-cream/45 text-xs">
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
        invalid ? 'border-red-400/60' : 'focus:border-caelens-gold/60 border-white/12',
        className,
      )}
    />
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
        invalid ? 'border-red-400/60' : 'focus:border-caelens-gold/60 border-white/12',
        className,
      )}
    />
  );
}

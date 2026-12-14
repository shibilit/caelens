'use client';

import {
  createContext,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

import { useFieldErrors } from '@/components/ui/field-errors';
import { cn } from '@/lib/utils';

/** Tells the control inside a field that the field is wrong. */
const Invalid = createContext(false);

interface FieldShellProps {
  label: string;
  hint?: string;
  error?: string;
  /** The server's name for this value, so its complaints land here. */
  name?: string;
  children: (ids: { inputId: string; describedBy?: string }) => ReactNode;
}

/**
 * Label, control, hint and error in one block.
 *
 * The shell owns the ids so the error and hint are always wired to the control
 * through aria-describedby — screen readers announce a validation failure
 * instead of leaving a field that is merely red.
 */
export function Field({ label, hint, error: given, name, children }: FieldShellProps) {
  const inputId = useId();
  const marked = useFieldErrors((state) => (name ? state.errors[name] : undefined));
  const clear = useFieldErrors((state) => state.clear);
  const error = given ?? marked;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    // The mark goes as soon as the value is being put right.
    <div
      // Also reddens a control that is not one of the styled ones below.
      className={cn(
        'space-y-2',
        error &&
          '[&_input]:!border-red-600 [&_select]:!border-red-600 [&_textarea]:!border-red-600',
      )}
      onChange={name && marked ? () => clear(name) : undefined}
    >
      <label
        htmlFor={inputId}
        className={cn(
          'block text-xs tracking-wide',
          error ? 'font-medium text-red-300' : 'text-caelens-muted',
        )}
      >
        {label}
      </label>

      <Invalid.Provider value={Boolean(error)}>
        {children({ inputId, describedBy: describedBy || undefined })}
      </Invalid.Provider>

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
  'w-full border bg-transparent px-4 py-3 text-sm text-white placeholder:text-caelens-cream/35 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-caelens-cream';

type InputProps = InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean };

export function Input({ className, invalid: given, ...props }: InputProps) {
  const marked = useContext(Invalid);
  const invalid = given ?? marked;

  return (
    <input
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        inputClasses,
        invalid
          ? 'border-red-600 bg-red-600/[0.04]'
          : 'border-caelens-line focus:border-caelens-cream',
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
export function Select({ className, invalid: given, children, ...props }: SelectProps) {
  const marked = useContext(Invalid);
  const invalid = given ?? marked;

  return (
    <select
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        inputClasses,
        '[&>option]:bg-caelens-bg appearance-none pr-10 [&>option]:text-white',
        invalid
          ? 'border-red-600 bg-red-600/[0.04]'
          : 'border-caelens-line focus:border-caelens-cream',
        className,
      )}
    >
      {children}
    </select>
  );
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean };

export function Textarea({ className, invalid: given, ...props }: TextareaProps) {
  const marked = useContext(Invalid);
  const invalid = given ?? marked;

  return (
    <textarea
      {...props}
      aria-invalid={invalid || undefined}
      className={cn(
        inputClasses,
        'min-h-24 resize-y',
        invalid
          ? 'border-red-600 bg-red-600/[0.04]'
          : 'border-caelens-line focus:border-caelens-cream',
        className,
      )}
    />
  );
}

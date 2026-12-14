'use client';

import { create } from 'zustand';

import type { FieldErrors } from '@/lib/form-errors';

interface FieldErrorStore {
  errors: FieldErrors;
  clear: (name?: string) => void;
}

/**
 * Which boxes are wrong right now, by name.
 *
 * Held in one place so that a form, or the request it sent, can mark a box
 * without passing anything down to it.
 */
export const useFieldErrors = create<FieldErrorStore>((set) => ({
  errors: {},
  clear: (name) =>
    set((state) => {
      if (name === undefined) return { errors: {} };
      if (!(name in state.errors)) return state;

      const errors = { ...state.errors };
      delete errors[name];
      return { errors };
    }),
}));

/**
 * Marks these boxes and takes the reader to the first one. Returns true when
 * there was nothing to mark, so a form can write `if (!markFields(…)) return`.
 */
export function markFields(errors: Record<string, string | false | null | undefined>): boolean {
  const found: FieldErrors = {};

  for (const [name, message] of Object.entries(errors)) {
    if (message) found[name] = message;
  }

  useFieldErrors.setState({ errors: found });
  if (Object.keys(found).length === 0) return true;

  // After the boxes have been drawn as wrong.
  setTimeout(() => {
    const first = document.querySelector<HTMLElement>('[aria-invalid="true"]');
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 50);

  return false;
}

/** What a form says above itself when it marked boxes. */
export function summarise(errors: Record<string, string | false | null | undefined>): string {
  const messages = Object.values(errors).filter((message): message is string => Boolean(message));

  return messages.length === 1
    ? messages[0]!
    : `Please check the ${messages.length} fields marked in red.`;
}

/** An email address good enough to send to; the server has the final say. */
export const looksLikeEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

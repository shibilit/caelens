'use client';

import { create } from 'zustand';

/**
 * Re-confirming before a sensitive action.
 *
 * The server answers a refund, payout or export that lacks a recent confirmation
 * with 403 and the code REAUTH_REQUIRED. `fetchWithReauth` notices that, asks the
 * person for their password (and code) in a dialog, and repeats the request, so
 * they never lose what they were doing.
 */

interface ReauthState {
  open: boolean;
  waiting: Array<(confirmed: boolean) => void>;
}

export const useReauth = create<ReauthState>(() => ({ open: false, waiting: [] }));

/** Opens the dialog. Resolves true once they have confirmed, false if they back out. */
export function requestReauth(): Promise<boolean> {
  return new Promise((resolve) => {
    // Several requests can need it at once; one dialog answers them all.
    useReauth.setState((state) => ({ open: true, waiting: [...state.waiting, resolve] }));
  });
}

export function settleReauth(confirmed: boolean): void {
  const { waiting } = useReauth.getState();
  useReauth.setState({ open: false, waiting: [] });
  waiting.forEach((resolve) => resolve(confirmed));
}

/** `fetch`, plus one automatic retry after the person re-confirms. */
export async function fetchWithReauth(input: string, init: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status !== 403) return response;

  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: string } | null;
  if (body?.code !== 'REAUTH_REQUIRED') return response;

  if (!(await requestReauth())) return response;
  return fetch(input, init);
}

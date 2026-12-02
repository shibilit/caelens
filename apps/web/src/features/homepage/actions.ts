'use server';

import { revalidateTag } from 'next/cache';

import { canUseAdmin, getSessionUser } from '@/features/auth/session';

/**
 * Drops the storefront's cached hero.
 *
 * The homepage holds its campaigns for a minute (see `get-campaigns.ts`),
 * which is right for a page nobody is editing and wrong for the admin who
 * just published something and wants to look at it. The dashboard calls this
 * after a change so "View store" shows the new state immediately.
 *
 * A server action is a public endpoint, so this checks the session even
 * though clearing a cache tag is harmless on its own — an unauthenticated
 * caller could otherwise hammer it and strip the homepage's cache on every
 * request.
 */
export async function revalidateHomepage(): Promise<void> {
  const user = await getSessionUser();
  if (!user || !canUseAdmin(user.role)) return;

  // Next 16 takes a cache profile alongside the tag. 'max' expires every
  // entry carrying it, which is what a publish means: no reader should still
  // be served the previous hero.
  revalidateTag('homepage-campaign', 'max');
}

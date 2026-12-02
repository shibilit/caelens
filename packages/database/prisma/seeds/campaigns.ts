/* eslint-disable no-console */
import { CampaignStatus, HeroAssetKind } from '../../src/generated/prisma/enums';
import type { PrismaClient } from '../../src/generated/prisma/client';

/**
 * Homepage campaigns for development.
 *
 * Campaigns point at hero assets, which are uploaded by an administrator
 * rather than seeded — so this adapts to whatever is in the library instead
 * of inventing rows that reference nothing. With no garments uploaded it
 * does nothing and says so.
 *
 * Idempotent: every write is keyed on a slug.
 */

const THEMES = [
  {
    name: 'Studio Gold',
    backgroundColor: '#171411',
    ringEnabled: true,
    ringColor: '#dda66d',
    ringSpeed: 0.08,
    lightIntensity: 1,
    isDefault: true,
  },
  {
    name: 'Cool Evening',
    backgroundColor: '#12141a',
    ringEnabled: true,
    ringColor: '#9fb4d8',
    ringSpeed: 0.05,
    lightIntensity: 0.85,
    isDefault: false,
  },
] as const;

/** Copy to attach to whatever garments exist, in order. */
const COPY = [
  {
    slug: 'elevate-your-style',
    name: 'Elevate Your Style',
    overline: "Men's Fashion",
    headingTop: 'Elevate',
    headingBottom: 'Your Style',
    subtitle: 'Premium everyday wear for modern men.',
    buttonText: 'Shop Now',
    buttonUrl: '/shop',
    priority: 10,
  },
  {
    slug: 'built-to-last',
    name: 'Built To Last',
    overline: 'New Season',
    headingTop: 'Built',
    headingBottom: 'To Last',
    subtitle: 'Considered construction, in fabrics that age well.',
    buttonText: 'See the range',
    buttonUrl: '/collections/shirts',
    priority: 5,
  },
  {
    slug: 'quietly-confident',
    name: 'Quietly Confident',
    overline: 'Everyday Edit',
    headingTop: 'Quietly',
    headingBottom: 'Confident',
    subtitle: 'Pieces that work as hard as the week does.',
    buttonText: 'Browse',
    buttonUrl: '/shop',
    priority: 0,
  },
] as const;

export async function seedCampaigns(prisma: PrismaClient): Promise<void> {
  const themeIds = new Map<string, string>();

  for (const theme of THEMES) {
    // `name` is unique, so it is the natural key for a re-run.
    const existing = await prisma.homepageSceneTheme.findUnique({ where: { name: theme.name } });

    const row = existing
      ? await prisma.homepageSceneTheme.update({
          where: { id: existing.id },
          data: { ...theme, isDefault: existing.isDefault },
        })
      : await prisma.homepageSceneTheme.create({ data: { ...theme } });

    themeIds.set(theme.name, row.id);
  }

  console.log(`Scene themes: ${THEMES.length}`);

  const garments = await prisma.heroAsset.findMany({
    where: { kind: HeroAssetKind.GARMENT },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
  });

  if (garments.length === 0) {
    console.log('No garment images in the library, so no campaigns were created.');
    console.log('Upload one at /admin/homepage, then run the seed again.');
    return;
  }

  const defaultTheme = themeIds.get('Studio Gold');
  let created = 0;

  for (const [index, copy] of COPY.entries()) {
    const garment = garments[index % garments.length];
    if (!garment) continue;

    const existing = await prisma.homepageCampaign.findUnique({ where: { slug: copy.slug } });

    if (existing) {
      // Leave an administrator's edits alone; only make sure it still points
      // at an image that exists.
      await prisma.homepageCampaign.update({
        where: { id: existing.id },
        data: { garmentAssetId: garment.id },
      });
      continue;
    }

    await prisma.homepageCampaign.create({
      data: {
        ...copy,
        garmentAssetId: garment.id,
        themeId: defaultTheme ?? null,
        status: CampaignStatus.PUBLISHED,
      },
    });

    created += 1;
  }

  console.log(`Campaigns: ${created} created, ${COPY.length - created} already present`);
}

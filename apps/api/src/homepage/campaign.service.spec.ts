import { SelectionMode } from '@caelens/database';

import { CampaignService } from './campaign.service';
import type { CampaignSelectionService } from './campaign-selection.service';
import type { HeroAssetService } from './hero-asset.service';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * What the storefront is handed, as opposed to how it was chosen.
 *
 * The selection rules have their own suite; these tests are about the
 * flattening step — the one place where a campaign's record becomes the
 * contract the hero renders, and where a missing backdrop has to resolve to
 * something rather than to null.
 */

const LIVE_BACKDROP = {
  id: 'asset-live-backdrop',
  kind: 'BACKDROP',
  imageUrl: '/uploads/live-backdrop.webp',
  focalPoint: '40% 60%',
  scrimStrength: 55,
  altText: 'The shop floor',
};

function garmentAsset() {
  return {
    id: 'asset-garment',
    imageUrl: '/uploads/garment.webp',
    modelUrl: null,
    altText: 'An overshirt',
    showRings: true,
    maskEdges: false,
    scalePercent: 100,
    offsetYPercent: 0,
  };
}

function campaign(overrides: Record<string, unknown> = {}) {
  return {
    id: 'campaign-1',
    name: 'December',
    status: 'PUBLISHED',
    overline: "Men's Fashion",
    headingTop: 'Elevate',
    headingBottom: 'Your Style',
    subtitle: 'Premium everyday wear.',
    buttonText: 'Shop Now',
    buttonUrl: '/shop',
    product: null,
    garmentAsset: garmentAsset(),
    backdropAsset: null,
    theme: null,
    ...overrides,
  };
}

function buildService({
  chosen,
  published = [],
  liveBackdrop = LIVE_BACKDROP,
}: {
  chosen: ReturnType<typeof campaign> | null;
  published?: Array<ReturnType<typeof campaign>>;
  liveBackdrop?: typeof LIVE_BACKDROP | null;
}) {
  const prisma = {
    homepageCampaign: { findMany: jest.fn().mockResolvedValue(published) },
    heroAsset: { findFirst: jest.fn().mockResolvedValue(liveBackdrop) },
  } as unknown as PrismaService;

  const selection = {
    resolve: jest.fn().mockResolvedValue({
      selection: {
        mode: chosen ? SelectionMode.ROTATION : SelectionMode.FALLBACK,
        campaignId: chosen?.id ?? null,
        periodKey: '2026-12-02',
      },
      campaign: chosen,
    }),
  } as unknown as CampaignSelectionService;

  const assets = {
    getComposition: jest.fn().mockResolvedValue({ backdrop: null, garment: null }),
  } as unknown as HeroAssetService;

  const audit = { record: jest.fn() } as unknown as AuditService;

  return new CampaignService(prisma, selection, assets, audit);
}

describe('CampaignService', () => {
  describe('a campaign that has not chosen a backdrop', () => {
    it('inherits whichever one is live', async () => {
      const service = buildService({ chosen: campaign() });

      const active = await service.active();

      expect(active.backdrop).toEqual({
        imageUrl: '/uploads/live-backdrop.webp',
        focalPoint: '40% 60%',
        scrimStrength: 55,
        altText: 'The shop floor',
      });
    });

    it('still answers with no backdrop when none is live', async () => {
      const service = buildService({ chosen: campaign(), liveBackdrop: null });

      const active = await service.active();

      // The storefront falls back to its bundled image here, which is the
      // only case in which it should.
      expect(active.backdrop).toBeNull();
    });
  });

  it('keeps a campaign’s own backdrop over the live one', async () => {
    const service = buildService({
      chosen: campaign({
        backdropAsset: {
          imageUrl: '/uploads/own.webp',
          focalPoint: '10% 10%',
          scrimStrength: 90,
          altText: 'Its own room',
        },
      }),
    });

    const active = await service.active();

    expect(active.backdrop?.imageUrl).toBe('/uploads/own.webp');
  });

  describe('the hero rail', () => {
    it('leads with the chosen campaign, whatever the query order was', async () => {
      const chosen = campaign({ id: 'chosen', name: 'Chosen' });

      const service = buildService({
        chosen,
        published: [campaign({ id: 'first-by-priority' }), chosen, campaign({ id: 'third' })],
      });

      const rail = await service.publishedForRail();

      expect(rail.map((entry) => entry.campaignId)).toEqual([
        'chosen',
        'first-by-priority',
        'third',
      ]);
    });

    it('describes the period once, not once per card', async () => {
      const chosen = campaign({ id: 'chosen' });

      const service = buildService({ chosen, published: [chosen, campaign({ id: 'other' })] });

      const rail = await service.publishedForRail();

      // selectionMode answers "why is the homepage showing this?", which is a
      // fact about the period. Claiming the other cards were scheduled would
      // be inventing a reason none of them has.
      expect(rail.every((entry) => entry.selectionMode === SelectionMode.ROTATION)).toBe(true);
      expect(rail.every((entry) => entry.periodKey === '2026-12-02')).toBe(true);
    });

    it('gives every card the live backdrop when none has its own', async () => {
      const chosen = campaign({ id: 'chosen' });

      const service = buildService({ chosen, published: [chosen, campaign({ id: 'other' })] });

      const rail = await service.publishedForRail();

      expect(rail.map((entry) => entry.backdrop?.imageUrl)).toEqual([
        '/uploads/live-backdrop.webp',
        '/uploads/live-backdrop.webp',
      ]);
    });

    it('reads the live backdrop once however long the rail is', async () => {
      const chosen = campaign({ id: 'chosen' });
      const service = buildService({
        chosen,
        published: [chosen, campaign({ id: 'b' }), campaign({ id: 'c' }), campaign({ id: 'd' })],
      });

      await service.publishedForRail();

      // One query for the whole rail, not one per card: the rail is on the
      // hot path for every homepage render.
      expect(
        (service as unknown as { prisma: PrismaService }).prisma.heroAsset.findFirst,
      ).toHaveBeenCalledTimes(1);
    });
  });

  describe('with no campaign at all', () => {
    it('answers with the live hero assets and a usable button', async () => {
      const service = buildService({ chosen: null });

      const active = await service.active();

      expect(active.campaignId).toBeNull();
      expect(active.selectionMode).toBe(SelectionMode.FALLBACK);
      expect(active.buttonUrl).toBe('/shop');
    });
  });
});

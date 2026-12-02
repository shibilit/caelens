import { Prisma, SelectionMode } from '@caelens/database';

import { CampaignSelectionService } from './campaign-selection.service';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * The selection rules, against a stubbed database.
 *
 * These are unit tests on purpose: the behaviour worth pinning down is the
 * order the four rules are applied in and what happens at their edges, and
 * that is much clearer when each test states the exact database state in two
 * lines than when it has to arrange rows first.
 */

const NOW = new Date('2026-12-02T06:00:00Z');

function campaign(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'campaign-1',
    name: 'Campaign',
    status: 'PUBLISHED',
    productId: null,
    priority: 0,
    rotationWeight: 1,
    isEligibleForRotation: true,
    garmentAsset: { id: 'asset-1' },
    backdropAsset: null,
    theme: null,
    product: null,
    ...overrides,
  };
}

interface Stub {
  settings?: Record<string, unknown>;
  override?: unknown;
  schedule?: unknown;
  recordedHistory?: unknown;
  eligible?: unknown[];
  recentHistory?: Array<{ campaignId: string }>;
  lastShown?: Array<{ campaignId: string; _max: { selectedAt: Date | null } }>;
  createHistory?: () => Promise<unknown>;
}

function buildService(stub: Stub) {
  const created: Array<Record<string, unknown>> = [];

  const prisma = {
    homepageRotationSettings: {
      upsert: jest.fn().mockResolvedValue({
        id: 'default',
        enabled: true,
        interval: 'DAY',
        intervalCount: 1,
        avoidRecentCount: 7,
        strategy: 'ROUND_ROBIN',
        timezone: 'Asia/Kolkata',
        ...stub.settings,
      }),
    },
    homepageOverride: {
      findFirst: jest.fn().mockResolvedValue(stub.override ?? null),
    },
    homepageCampaignSchedule: {
      findFirst: jest.fn().mockResolvedValue(stub.schedule ?? null),
    },
    homepageCampaign: {
      findMany: jest.fn().mockResolvedValue(stub.eligible ?? []),
    },
    homepageRotationHistory: {
      findUnique: jest.fn().mockResolvedValue(stub.recordedHistory ?? null),
      findMany: jest.fn().mockResolvedValue(stub.recentHistory ?? []),
      groupBy: jest.fn().mockResolvedValue(stub.lastShown ?? []),
      create: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
        if (stub.createHistory) return stub.createHistory();
        created.push(data);
        return data;
      }),
    },
  } as unknown as PrismaService;

  return { service: new CampaignSelectionService(prisma), prisma, created };
}

describe('CampaignSelectionService', () => {
  describe('the four rules, in order', () => {
    it('an override beats an open schedule and rotation', async () => {
      const pinned = campaign({ id: 'pinned' });
      const { service } = buildService({
        override: { id: 'o1', campaign: pinned, campaignId: 'pinned' },
        schedule: { campaign: campaign({ id: 'scheduled' }) },
        eligible: [campaign({ id: 'rotating' })],
      });

      const { selection, campaign: chosen } = await service.resolve(NOW);

      expect(selection.mode).toBe(SelectionMode.OVERRIDE);
      expect(chosen?.id).toBe('pinned');
    });

    it('an open schedule beats rotation', async () => {
      const { service } = buildService({
        schedule: { campaign: campaign({ id: 'scheduled' }) },
        eligible: [campaign({ id: 'rotating' })],
      });

      const { selection, campaign: chosen } = await service.resolve(NOW);

      expect(selection.mode).toBe(SelectionMode.SCHEDULED);
      expect(chosen?.id).toBe('scheduled');
    });

    it('rotation runs when nothing is pinned or scheduled', async () => {
      const { service } = buildService({ eligible: [campaign({ id: 'rotating' })] });

      const { selection, campaign: chosen } = await service.resolve(NOW);

      expect(selection.mode).toBe(SelectionMode.ROTATION);
      expect(chosen?.id).toBe('rotating');
    });

    it('falls back when nothing at all is eligible', async () => {
      const { service } = buildService({ eligible: [] });

      const { selection, campaign: chosen } = await service.resolve(NOW);

      expect(selection.mode).toBe(SelectionMode.FALLBACK);
      expect(chosen).toBeNull();
    });

    it('skips rotation entirely when it is switched off', async () => {
      const { service } = buildService({
        settings: { enabled: false },
        eligible: [campaign({ id: 'rotating' })],
      });

      const { selection } = await service.resolve(NOW);

      expect(selection.mode).toBe(SelectionMode.FALLBACK);
    });
  });

  describe('a campaign that is no longer publishable', () => {
    it('is not resurrected by an override pointing at it', async () => {
      const { service } = buildService({
        override: {
          id: 'o1',
          campaignId: 'paused',
          campaign: campaign({ id: 'paused', status: 'PAUSED' }),
        },
        schedule: { campaign: campaign({ id: 'scheduled' }) },
      });

      const { selection, campaign: chosen } = await service.resolve(NOW);

      expect(selection.mode).toBe(SelectionMode.SCHEDULED);
      expect(chosen?.id).toBe('scheduled');
    });

    it('is re-selected away from when the period already recorded it', async () => {
      const { service } = buildService({
        recordedHistory: {
          campaignId: 'paused',
          campaign: campaign({ id: 'paused', status: 'ARCHIVED' }),
        },
        eligible: [campaign({ id: 'replacement' })],
      });

      const { campaign: chosen } = await service.resolve(NOW);

      expect(chosen?.id).toBe('replacement');
    });
  });

  describe('a period holds its choice', () => {
    it('reuses the campaign already recorded for this period', async () => {
      const { service, prisma } = buildService({
        recordedHistory: { campaignId: 'already', campaign: campaign({ id: 'already' }) },
        eligible: [campaign({ id: 'something-else' })],
      });

      const { campaign: chosen } = await service.resolve(NOW);

      expect(chosen?.id).toBe('already');
      // Nothing new was written: a reload must not reshuffle the homepage.
      expect(prisma.homepageRotationHistory.create).not.toHaveBeenCalled();
    });

    it('records the period key, not just the date', async () => {
      const { service, created } = buildService({ eligible: [campaign({ id: 'rotating' })] });

      await service.resolve(NOW);

      expect(created[0]).toMatchObject({
        periodKey: '2026-12-02',
        campaignId: 'rotating',
        mode: SelectionMode.ROTATION,
      });
    });

    it('defers to the winner when two requests race for the same period', async () => {
      const conflict = new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: 'test',
      });

      const { service, prisma } = buildService({
        eligible: [campaign({ id: 'our-pick' })],
        createHistory: () => Promise.reject(conflict),
      });

      // The first read finds nothing; the read after the clash finds the
      // winner's row.
      (prisma.homepageRotationHistory.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          campaignId: 'their-pick',
          campaign: campaign({ id: 'their-pick' }),
        });

      const { campaign: chosen } = await service.resolve(NOW);

      expect(chosen?.id).toBe('their-pick');
    });
  });

  describe('not repeating itself', () => {
    it('sets aside campaigns shown in recent periods', async () => {
      const { service } = buildService({
        eligible: [campaign({ id: 'shown-yesterday' }), campaign({ id: 'not-shown' })],
        recentHistory: [{ campaignId: 'shown-yesterday' }],
      });

      const { campaign: chosen } = await service.resolve(NOW);

      expect(chosen?.id).toBe('not-shown');
    });

    it('relaxes the rule rather than falling back when everything is recent', async () => {
      const { service } = buildService({
        eligible: [campaign({ id: 'a' }), campaign({ id: 'b' })],
        recentHistory: [{ campaignId: 'a' }, { campaignId: 'b' }],
      });

      const { selection, campaign: chosen } = await service.resolve(NOW);

      // A shop with two campaigns and a seven-day memory must still have a
      // homepage.
      expect(selection.mode).toBe(SelectionMode.ROTATION);
      expect(['a', 'b']).toContain(chosen?.id);
    });

    it('does not look back at all when avoidRecentCount is zero', async () => {
      const { service, prisma } = buildService({
        settings: { avoidRecentCount: 0 },
        eligible: [campaign({ id: 'a' })],
      });

      await service.resolve(NOW);

      expect(prisma.homepageRotationHistory.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { periodKey: { in: [] } } }),
      );
    });
  });

  describe('round robin', () => {
    it('picks the one shown longest ago', async () => {
      const { service } = buildService({
        eligible: [campaign({ id: 'recent' }), campaign({ id: 'stale' })],
        lastShown: [
          { campaignId: 'recent', _max: { selectedAt: new Date('2026-11-30T00:00:00Z') } },
          { campaignId: 'stale', _max: { selectedAt: new Date('2026-11-01T00:00:00Z') } },
        ],
      });

      const { campaign: chosen } = await service.resolve(NOW);

      expect(chosen?.id).toBe('stale');
    });

    it('treats a campaign never shown as the oldest', async () => {
      const { service } = buildService({
        eligible: [campaign({ id: 'shown-once' }), campaign({ id: 'brand-new' })],
        lastShown: [
          { campaignId: 'shown-once', _max: { selectedAt: new Date('2026-11-01T00:00:00Z') } },
        ],
      });

      const { campaign: chosen } = await service.resolve(NOW);

      expect(chosen?.id).toBe('brand-new');
    });

    it('breaks a tie deterministically, so two servers agree', async () => {
      const build = () =>
        buildService({
          eligible: [campaign({ id: 'bbb', priority: 5 }), campaign({ id: 'aaa', priority: 5 })],
        });

      const first = await build().service.resolve(NOW);
      const second = await build().service.resolve(NOW);

      expect(first.campaign?.id).toBe(second.campaign?.id);
    });

    it('prefers higher priority when recency ties', async () => {
      const { service } = buildService({
        eligible: [campaign({ id: 'low', priority: 1 }), campaign({ id: 'high', priority: 9 })],
      });

      const { campaign: chosen } = await service.resolve(NOW);

      expect(chosen?.id).toBe('high');
    });
  });
});

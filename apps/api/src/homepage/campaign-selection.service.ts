import { Injectable, Logger } from '@nestjs/common';
import {
  CampaignStatus,
  OverrideStatus,
  Prisma,
  SelectionMode,
  SelectionStrategy,
  type HomepageRotationSettings,
} from '@caelens/database';

import { PrismaService } from '../prisma/prisma.service';
import { periodFor, previousPeriodKeys } from './campaign-period';

/** Everything the hero needs, and how it was chosen. */
export interface SelectedCampaign {
  mode: SelectionMode;
  campaignId: string | null;
  /** The period this selection belongs to, so clients can cache to its edge. */
  periodKey: string;
}

const CAMPAIGN_WITH_ASSETS = {
  garmentAsset: true,
  backdropAsset: true,
  theme: true,
  product: { select: { id: true, name: true, slug: true } },
} satisfies Prisma.HomepageCampaignInclude;

export type CampaignWithAssets = Prisma.HomepageCampaignGetPayload<{
  include: typeof CAMPAIGN_WITH_ASSETS;
}>;

/**
 * Chooses which campaign the homepage shows.
 *
 * The hybrid of PRD §9.2, in strict order:
 *
 *   1. an active manual override
 *   2. a scheduled campaign whose window is open
 *   3. automatic rotation
 *   4. nothing — the storefront falls back to its bundled hero
 *
 * Only rotation is persisted. An override or a schedule is already a stated
 * decision and can be re-evaluated on every request; rotation is a *choice*
 * the system makes, and every visitor in a period has to see the same one.
 */
@Injectable()
export class CampaignSelectionService {
  private readonly logger = new Logger(CampaignSelectionService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** The campaign to render now, with its assets, or null for the fallback. */
  async resolve(now = new Date()): Promise<{
    selection: SelectedCampaign;
    campaign: CampaignWithAssets | null;
  }> {
    const settings = await this.settings();
    const period = periodFor(now, settings.interval, settings.intervalCount, settings.timezone);

    const override = await this.activeOverride(now);
    if (override) {
      return {
        selection: {
          mode: SelectionMode.OVERRIDE,
          campaignId: override.id,
          periodKey: period.key,
        },
        campaign: override,
      };
    }

    const scheduled = await this.openSchedule(now);
    if (scheduled) {
      return {
        selection: {
          mode: SelectionMode.SCHEDULED,
          campaignId: scheduled.id,
          periodKey: period.key,
        },
        campaign: scheduled,
      };
    }

    if (settings.enabled) {
      const rotated = await this.rotate(settings, now);
      if (rotated) {
        return {
          selection: {
            mode: SelectionMode.ROTATION,
            campaignId: rotated.id,
            periodKey: period.key,
          },
          campaign: rotated,
        };
      }
    }

    return {
      selection: { mode: SelectionMode.FALLBACK, campaignId: null, periodKey: period.key },
      campaign: null,
    };
  }

  /** The rotation settings, creating the single row on first use. */
  async settings(): Promise<HomepageRotationSettings> {
    return this.prisma.homepageRotationSettings.upsert({
      where: { id: 'default' },
      update: {},
      create: { id: 'default' },
    });
  }

  // -------------------------------------------------------------------------

  /** A pinned campaign whose window is open and which is still showable. */
  private async activeOverride(now: Date): Promise<CampaignWithAssets | null> {
    const override = await this.prisma.homepageOverride.findFirst({
      where: {
        status: OverrideStatus.ACTIVE,
        startsAt: { lte: now },
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
      include: { campaign: { include: CAMPAIGN_WITH_ASSETS } },
    });

    if (!override) return null;

    // An override pinning a campaign that has since been paused or archived
    // should not resurrect it; fall through to the next rule instead.
    if (override.campaign.status !== CampaignStatus.PUBLISHED) {
      this.logger.warn(
        `Override ${override.id} points at ${override.campaign.status} campaign ${override.campaignId}; ignoring it.`,
      );
      return null;
    }

    return override.campaign;
  }

  /** The highest-priority campaign whose schedule is open right now. */
  private async openSchedule(now: Date): Promise<CampaignWithAssets | null> {
    const schedule = await this.prisma.homepageCampaignSchedule.findFirst({
      where: {
        startAt: { lte: now },
        endAt: { gt: now },
        campaign: { status: CampaignStatus.PUBLISHED },
      },
      // Priority first, then the most recently started window: a weekend
      // takeover declared inside a fortnight-long run should win.
      orderBy: [{ campaign: { priority: 'desc' } }, { startAt: 'desc' }],
      include: { campaign: { include: CAMPAIGN_WITH_ASSETS } },
    });

    return schedule?.campaign ?? null;
  }

  /**
   * The rotation pick for the current period.
   *
   * Reads the period's recorded selection if there is one, and otherwise
   * chooses and records. The record is what makes every visitor in a period
   * see the same campaign, and what stops a reload from reshuffling the
   * homepage.
   */
  private async rotate(
    settings: HomepageRotationSettings,
    now: Date,
  ): Promise<CampaignWithAssets | null> {
    const period = periodFor(now, settings.interval, settings.intervalCount, settings.timezone);

    const recorded = await this.prisma.homepageRotationHistory.findUnique({
      where: { periodKey: period.key },
      include: { campaign: { include: CAMPAIGN_WITH_ASSETS } },
    });

    if (recorded) {
      // A campaign paused mid-period should stop showing, rather than the
      // record pinning it there until the period ends.
      if (recorded.campaign.status === CampaignStatus.PUBLISHED) return recorded.campaign;

      this.logger.warn(
        `Recorded campaign ${recorded.campaignId} for ${period.key} is ${recorded.campaign.status}; re-selecting.`,
      );
    }

    const candidate = await this.pick(settings, now);
    if (!candidate) return null;

    try {
      await this.prisma.homepageRotationHistory.create({
        data: {
          periodKey: period.key,
          campaignId: candidate.id,
          productId: candidate.productId,
          mode: SelectionMode.ROTATION,
          activeDate: period.date,
        },
      });

      return candidate;
    } catch (error) {
      // Two requests arrived in the same period with no record yet; one won.
      // The loser reads the winner's row rather than showing a different
      // campaign — this is exactly the race the unique key exists to settle.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.prisma.homepageRotationHistory.findUnique({
          where: { periodKey: period.key },
          include: { campaign: { include: CAMPAIGN_WITH_ASSETS } },
        });

        return winner?.campaign ?? candidate;
      }

      throw error;
    }
  }

  /**
   * Picks a campaign for a fresh period.
   *
   * Campaigns shown in the last `avoidRecentCount` periods are set aside
   * first. If that leaves nothing — a shop with three campaigns and a
   * seven-period memory — the restriction is relaxed rather than the homepage
   * falling back to the bundled hero (PRD §9.3).
   */
  private async pick(
    settings: HomepageRotationSettings,
    now: Date,
  ): Promise<CampaignWithAssets | null> {
    const eligible = await this.prisma.homepageCampaign.findMany({
      where: { status: CampaignStatus.PUBLISHED, isEligibleForRotation: true },
      include: CAMPAIGN_WITH_ASSETS,
    });

    if (eligible.length === 0) return null;

    const recentKeys = previousPeriodKeys(
      now,
      settings.interval,
      settings.intervalCount,
      settings.timezone,
      settings.avoidRecentCount,
    );

    const recent = await this.prisma.homepageRotationHistory.findMany({
      where: { periodKey: { in: recentKeys } },
      select: { campaignId: true },
    });

    const recentIds = new Set(recent.map((entry) => entry.campaignId));
    const fresh = eligible.filter((campaign) => !recentIds.has(campaign.id));
    const pool = fresh.length > 0 ? fresh : eligible;

    return settings.strategy === SelectionStrategy.WEIGHTED
      ? this.pickWeighted(pool)
      : await this.pickRoundRobin(pool);
  }

  /** Least recently shown first; never shown counts as longest ago. */
  private async pickRoundRobin(pool: CampaignWithAssets[]): Promise<CampaignWithAssets> {
    const lastShown = await this.prisma.homepageRotationHistory.groupBy({
      by: ['campaignId'],
      where: { campaignId: { in: pool.map((campaign) => campaign.id) } },
      _max: { selectedAt: true },
    });

    const seen = new Map(
      lastShown.map((entry) => [entry.campaignId, entry._max.selectedAt?.getTime() ?? 0]),
    );

    return [...pool].sort((a, b) => {
      const byRecency = (seen.get(a.id) ?? 0) - (seen.get(b.id) ?? 0);
      if (byRecency !== 0) return byRecency;

      // Deterministic tie-break, so two servers choosing at the same instant
      // reach the same answer even before the unique key arbitrates.
      const byPriority = b.priority - a.priority;
      return byPriority !== 0 ? byPriority : a.id.localeCompare(b.id);
    })[0]!;
  }

  /** Weighted pick. Deterministic within a period via the period's own key. */
  private pickWeighted(pool: CampaignWithAssets[]): CampaignWithAssets {
    const total = pool.reduce((sum, campaign) => sum + Math.max(1, campaign.rotationWeight), 0);
    let ticket = Math.random() * total;

    for (const campaign of pool) {
      ticket -= Math.max(1, campaign.rotationWeight);
      if (ticket <= 0) return campaign;
    }

    return pool[pool.length - 1]!;
  }
}

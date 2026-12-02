import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  CampaignStatus,
  HeroAssetKind,
  OverrideStatus,
  Prisma,
  SelectionMode,
  type HomepageRotationSettings,
} from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { slugify, uniqueSlug } from '../catalogue/slug';
import { PrismaService } from '../prisma/prisma.service';
import { CampaignSelectionService, type CampaignWithAssets } from './campaign-selection.service';
import type {
  ActiveCampaignDto,
  CampaignBackdropDto,
  CreateOverrideDto,
  CreateScheduleDto,
  UpdateRotationDto,
  UpsertCampaignDto,
  UpsertThemeDto,
} from './dto/campaign.dto';
import { HeroAssetService } from './hero-asset.service';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/** The look the storefront falls back to when no campaign applies. */
const FALLBACK_THEME = {
  backgroundColor: '#171411',
  ringEnabled: true,
  ringColor: '#dda66d',
  ringSpeed: 0.08,
  lightIntensity: 1,
};

@Injectable()
export class CampaignService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly selection: CampaignSelectionService,
    private readonly assets: HeroAssetService,
    private readonly audit: AuditService,
  ) {}

  // -------------------------------------------------------------------------
  // Storefront
  // -------------------------------------------------------------------------

  /**
   * The campaign on screen right now.
   *
   * When nothing applies, this still answers with the active hero assets and
   * the default theme rather than null: the homepage always has something to
   * render, and asking it to handle "no campaign" separately would mean two
   * code paths for one piece of UI.
   */
  async active(): Promise<ActiveCampaignDto> {
    const { selection, campaign } = await this.selection.resolve();

    if (!campaign) {
      const composition = await this.assets.getComposition();

      return {
        campaignId: null,
        selectionMode: SelectionMode.FALLBACK,
        periodKey: selection.periodKey,
        overline: '',
        headingTop: '',
        headingBottom: '',
        subtitle: '',
        buttonText: 'Shop Now',
        buttonUrl: '/shop',
        product: null,
        garment: composition.garment
          ? {
              imageUrl: composition.garment.imageUrl,
              modelUrl: composition.garment.modelUrl,
              altText: composition.garment.altText,
              showRings: composition.garment.showRings,
              maskEdges: composition.garment.maskEdges,
              scalePercent: composition.garment.scalePercent,
              offsetYPercent: composition.garment.offsetYPercent,
            }
          : null,
        backdrop: composition.backdrop
          ? {
              imageUrl: composition.backdrop.imageUrl,
              focalPoint: composition.backdrop.focalPoint,
              scrimStrength: composition.backdrop.scrimStrength,
              altText: composition.backdrop.altText,
            }
          : null,
        theme: FALLBACK_THEME,
      };
    }

    return this.toActiveDto(
      campaign,
      selection.mode,
      selection.periodKey,
      await this.fallbackBackdrop(),
    );
  }

  /**
   * Published campaigns, for the hero's slide rail.
   *
   * The active one first, so the rail opens on what is already showing.
   *
   * Every entry carries the same `selectionMode` and `periodKey`, because
   * both describe this period's selection rather than the individual card —
   * the other campaigns in the rail were not chosen by anything, they are
   * simply published and available for a visitor to click. Labelling them
   * "scheduled" would read as a claim about them that is not true.
   */
  async publishedForRail(limit = 4): Promise<ActiveCampaignDto[]> {
    const { selection, campaign } = await this.selection.resolve();
    const fallbackBackdrop = await this.fallbackBackdrop();

    const rows = await this.prisma.homepageCampaign.findMany({
      where: { status: CampaignStatus.PUBLISHED },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      take: limit,
      include: {
        garmentAsset: true,
        backdropAsset: true,
        theme: true,
        product: { select: { id: true, name: true, slug: true } },
      },
    });

    const ordered = campaign
      ? [campaign, ...rows.filter((row) => row.id !== campaign.id)].slice(0, limit)
      : rows;

    return ordered.map((row) =>
      this.toActiveDto(row, selection.mode, selection.periodKey, fallbackBackdrop),
    );
  }

  async bySlug(slug: string): Promise<ActiveCampaignDto> {
    const campaign = await this.prisma.homepageCampaign.findFirst({
      where: { slug, status: CampaignStatus.PUBLISHED },
      include: {
        garmentAsset: true,
        backdropAsset: true,
        theme: true,
        product: { select: { id: true, name: true, slug: true } },
      },
    });

    if (!campaign) throw new NotFoundException('Campaign not found');

    const { selection } = await this.selection.resolve();
    return this.toActiveDto(
      campaign,
      selection.mode,
      selection.periodKey,
      await this.fallbackBackdrop(),
    );
  }

  // -------------------------------------------------------------------------
  // Dashboard: campaigns
  // -------------------------------------------------------------------------

  async list() {
    const campaigns = await this.prisma.homepageCampaign.findMany({
      where: { status: { not: CampaignStatus.ARCHIVED } },
      orderBy: [{ status: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
      include: {
        garmentAsset: { select: { id: true, name: true, imageUrl: true, modelUrl: true } },
        theme: { select: { id: true, name: true } },
        product: { select: { id: true, name: true, slug: true } },
        schedules: { orderBy: { startAt: 'asc' } },
        _count: { select: { history: true } },
      },
    });

    const { selection } = await this.selection.resolve();

    return campaigns.map((campaign) => ({
      ...campaign,
      isLive: campaign.id === selection.campaignId,
    }));
  }

  async create(dto: UpsertCampaignDto, actor: ActorContext) {
    await this.assertGarment(dto.garmentAssetId);
    if (dto.backdropAssetId) await this.assertBackdrop(dto.backdropAssetId);

    const slug = await uniqueSlug(dto.slug ?? slugify(dto.name), (candidate) =>
      this.prisma.homepageCampaign.count({ where: { slug: candidate } }),
    );

    const campaign = await this.prisma.homepageCampaign.create({
      data: { ...this.writableFields(dto), slug },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.campaign_created',
      entityType: 'homepage_campaign',
      entityId: campaign.id,
      metadata: { name: campaign.name },
      ipAddress: actor.ipAddress,
    });

    return campaign;
  }

  async update(id: string, dto: UpsertCampaignDto, actor: ActorContext) {
    await this.mustExist(id);
    await this.assertGarment(dto.garmentAssetId);
    if (dto.backdropAssetId) await this.assertBackdrop(dto.backdropAssetId);

    const campaign = await this.prisma.homepageCampaign.update({
      where: { id },
      data: this.writableFields(dto),
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.campaign_updated',
      entityType: 'homepage_campaign',
      entityId: id,
      metadata: { name: campaign.name },
      ipAddress: actor.ipAddress,
    });

    return campaign;
  }

  async setStatus(id: string, status: CampaignStatus, actor: ActorContext) {
    await this.mustExist(id);

    const campaign = await this.prisma.homepageCampaign.update({ where: { id }, data: { status } });

    await this.audit.record({
      actorId: actor.actorId,
      action: `homepage.campaign_${status.toLowerCase()}`,
      entityType: 'homepage_campaign',
      entityId: id,
      metadata: { name: campaign.name },
      ipAddress: actor.ipAddress,
    });

    return campaign;
  }

  // -------------------------------------------------------------------------
  // Dashboard: schedules
  // -------------------------------------------------------------------------

  async addSchedule(campaignId: string, dto: CreateScheduleDto, actor: ActorContext) {
    await this.mustExist(campaignId);

    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);

    if (endAt <= startAt) {
      throw new BadRequestException('The end of a window must come after its start.');
    }

    const schedule = await this.prisma.homepageCampaignSchedule.create({
      data: { campaignId, startAt, endAt, timezone: dto.timezone ?? 'Asia/Kolkata' },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.schedule_created',
      entityType: 'homepage_campaign',
      entityId: campaignId,
      metadata: { startAt: dto.startAt, endAt: dto.endAt },
      ipAddress: actor.ipAddress,
    });

    return schedule;
  }

  async removeSchedule(id: string, actor: ActorContext): Promise<void> {
    const schedule = await this.prisma.homepageCampaignSchedule.findUnique({ where: { id } });
    if (!schedule) throw new NotFoundException('Schedule not found');

    await this.prisma.homepageCampaignSchedule.delete({ where: { id } });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.schedule_deleted',
      entityType: 'homepage_campaign',
      entityId: schedule.campaignId,
      ipAddress: actor.ipAddress,
    });
  }

  // -------------------------------------------------------------------------
  // Dashboard: overrides
  // -------------------------------------------------------------------------

  /**
   * Pins a campaign above schedule and rotation.
   *
   * Only one can be active, enforced by a partial unique index, so creating a
   * new one cancels the old in the same transaction rather than failing with
   * a constraint error the admin would have to interpret.
   */
  async createOverride(dto: CreateOverrideDto, actor: ActorContext) {
    const campaign = await this.mustExist(dto.campaignId);

    if (campaign.status !== CampaignStatus.PUBLISHED) {
      throw new BadRequestException('Publish the campaign before pinning it to the homepage.');
    }

    const expiresAt = new Date(dto.expiresAt);
    if (expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Choose an expiry in the future.');
    }

    const [, override] = await this.prisma.$transaction([
      this.prisma.homepageOverride.updateMany({
        where: { status: OverrideStatus.ACTIVE },
        data: { status: OverrideStatus.CANCELLED },
      }),
      this.prisma.homepageOverride.create({
        data: { campaignId: dto.campaignId, expiresAt, note: dto.note ?? null },
      }),
    ]);

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.override_created',
      entityType: 'homepage_campaign',
      entityId: dto.campaignId,
      metadata: { expiresAt: dto.expiresAt, note: dto.note },
      ipAddress: actor.ipAddress,
    });

    return override;
  }

  async cancelOverride(id: string, actor: ActorContext): Promise<void> {
    const override = await this.prisma.homepageOverride.findUnique({ where: { id } });
    if (!override) throw new NotFoundException('Override not found');

    await this.prisma.homepageOverride.update({
      where: { id },
      data: { status: OverrideStatus.CANCELLED },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.override_cancelled',
      entityType: 'homepage_campaign',
      entityId: override.campaignId,
      ipAddress: actor.ipAddress,
    });
  }

  /** The pin in force now, if any. */
  async activeOverride() {
    return this.prisma.homepageOverride.findFirst({
      where: {
        status: OverrideStatus.ACTIVE,
        startsAt: { lte: new Date() },
        expiresAt: { gt: new Date() },
      },
      include: { campaign: { select: { id: true, name: true, slug: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  // -------------------------------------------------------------------------
  // Dashboard: rotation, history, themes
  // -------------------------------------------------------------------------

  async rotationSettings(): Promise<HomepageRotationSettings> {
    return this.selection.settings();
  }

  async updateRotation(dto: UpdateRotationDto, actor: ActorContext) {
    await this.selection.settings();

    const settings = await this.prisma.homepageRotationSettings.update({
      where: { id: 'default' },
      data: { ...dto },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.rotation_updated',
      entityType: 'homepage_rotation',
      entityId: 'default',
      metadata: { ...dto },
      ipAddress: actor.ipAddress,
    });

    return settings;
  }

  async history(limit = 60) {
    return this.prisma.homepageRotationHistory.findMany({
      orderBy: { selectedAt: 'desc' },
      take: limit,
      include: { campaign: { select: { id: true, name: true, slug: true } } },
    });
  }

  async themes() {
    return this.prisma.homepageSceneTheme.findMany({
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async createTheme(dto: UpsertThemeDto, actor: ActorContext) {
    const theme = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.homepageSceneTheme.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.homepageSceneTheme.create({ data: { ...dto } });
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.theme_created',
      entityType: 'homepage_theme',
      entityId: theme.id,
      metadata: { name: theme.name },
      ipAddress: actor.ipAddress,
    });

    return theme;
  }

  // -------------------------------------------------------------------------

  private writableFields(dto: UpsertCampaignDto) {
    return {
      name: dto.name,
      garmentAssetId: dto.garmentAssetId,
      backdropAssetId: dto.backdropAssetId ?? null,
      themeId: dto.themeId ?? null,
      productId: dto.productId ?? null,
      overline: dto.overline ?? '',
      headingTop: dto.headingTop,
      headingBottom: dto.headingBottom,
      subtitle: dto.subtitle ?? '',
      buttonText: dto.buttonText ?? 'Shop Now',
      buttonUrl: dto.buttonUrl ?? '/shop',
      priority: dto.priority ?? 0,
      rotationWeight: dto.rotationWeight ?? 1,
      isEligibleForRotation: dto.isEligibleForRotation ?? true,
    } satisfies Prisma.HomepageCampaignUncheckedUpdateInput;
  }

  private async mustExist(id: string) {
    const campaign = await this.prisma.homepageCampaign.findUnique({ where: { id } });
    if (!campaign) throw new NotFoundException('Campaign not found');
    return campaign;
  }

  /** A campaign without a garment has nothing to show, so the kind matters. */
  private async assertGarment(id: string): Promise<void> {
    const asset = await this.prisma.heroAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException('Garment image not found');

    if (asset.kind !== HeroAssetKind.GARMENT) {
      throw new BadRequestException('That image is a backdrop, not a garment.');
    }
  }

  private async assertBackdrop(id: string): Promise<void> {
    const asset = await this.prisma.heroAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException('Backdrop image not found');

    if (asset.kind !== HeroAssetKind.BACKDROP) {
      throw new BadRequestException('That image is a garment, not a backdrop.');
    }
  }

  /**
   * The backdrop a campaign that has not chosen one inherits.
   *
   * Most campaigns are a change of garment and copy against the same room.
   * Making every one of them re-pick the photograph would be busywork, and
   * leaving them with no backdrop at all would drop the storefront back to
   * the image bundled in the build — losing the one the admin uploaded.
   */
  private async fallbackBackdrop(): Promise<CampaignBackdropDto | null> {
    const asset = await this.prisma.heroAsset.findFirst({
      where: { kind: HeroAssetKind.BACKDROP, isActive: true },
    });

    if (!asset) return null;

    return {
      imageUrl: asset.imageUrl,
      focalPoint: asset.focalPoint,
      scrimStrength: asset.scrimStrength,
      altText: asset.altText,
    };
  }

  private toActiveDto(
    campaign: CampaignWithAssets,
    mode: SelectionMode,
    periodKey: string,
    fallbackBackdrop: CampaignBackdropDto | null = null,
  ): ActiveCampaignDto {
    return {
      campaignId: campaign.id,
      selectionMode: mode,
      periodKey,
      overline: campaign.overline,
      headingTop: campaign.headingTop,
      headingBottom: campaign.headingBottom,
      subtitle: campaign.subtitle,
      buttonText: campaign.buttonText,
      buttonUrl: campaign.buttonUrl,
      product: campaign.product,
      garment: {
        imageUrl: campaign.garmentAsset.imageUrl,
        modelUrl: campaign.garmentAsset.modelUrl,
        altText: campaign.garmentAsset.altText,
        showRings: campaign.garmentAsset.showRings,
        maskEdges: campaign.garmentAsset.maskEdges,
        scalePercent: campaign.garmentAsset.scalePercent,
        offsetYPercent: campaign.garmentAsset.offsetYPercent,
      },
      backdrop: campaign.backdropAsset
        ? {
            imageUrl: campaign.backdropAsset.imageUrl,
            focalPoint: campaign.backdropAsset.focalPoint,
            scrimStrength: campaign.backdropAsset.scrimStrength,
            altText: campaign.backdropAsset.altText,
          }
        : fallbackBackdrop,
      theme: campaign.theme
        ? {
            backgroundColor: campaign.theme.backgroundColor,
            ringEnabled: campaign.theme.ringEnabled,
            ringColor: campaign.theme.ringColor,
            ringSpeed: campaign.theme.ringSpeed,
            lightIntensity: campaign.theme.lightIntensity,
          }
        : FALLBACK_THEME,
    };
  }
}

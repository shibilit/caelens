import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { HeroAssetKind, type HeroAsset } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import type {
  CreateHeroAssetDto,
  HeroAssetDto,
  HeroCompositionDto,
  UpdateHeroAssetDto,
} from './dto/hero-asset.dto';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

@Injectable()
export class HeroAssetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Everything the homepage hero renders, in one query.
   * A null means the storefront falls back to its bundled asset.
   */
  async getComposition(): Promise<HeroCompositionDto> {
    const active = await this.prisma.heroAsset.findMany({ where: { isActive: true } });

    const find = (kind: HeroAssetKind) => {
      const asset = active.find((candidate) => candidate.kind === kind);
      return asset ? toDto(asset) : null;
    };

    return { backdrop: find(HeroAssetKind.BACKDROP), garment: find(HeroAssetKind.GARMENT) };
  }

  async list(kind?: HeroAssetKind): Promise<HeroAssetDto[]> {
    const rows = await this.prisma.heroAsset.findMany({
      where: kind ? { kind } : undefined,
      orderBy: [{ kind: 'asc' }, { isActive: 'desc' }, { createdAt: 'desc' }],
    });

    return rows.map(toDto);
  }

  async create(file: Buffer, dto: CreateHeroAssetDto, actor: ActorContext): Promise<HeroAssetDto> {
    const stored = await this.uploads.saveImage(file);

    try {
      const asset = await this.prisma.heroAsset.create({
        data: {
          kind: dto.kind,
          name: dto.name,
          imageUrl: stored.url,
          altText: dto.altText ?? '',
          focalPoint: dto.focalPoint ?? '50% 50%',
          scrimStrength: dto.scrimStrength ?? 70,
          showRings: dto.showRings ?? true,
          maskEdges: dto.maskEdges ?? false,
          scalePercent: dto.scalePercent ?? 100,
          offsetYPercent: dto.offsetYPercent ?? 0,
          width: stored.width,
          height: stored.height,
          byteSize: stored.byteSize,
          contentType: stored.contentType,
          uploadedById: actor.actorId,
        },
      });

      await this.audit.record({
        actorId: actor.actorId,
        action: 'homepage.asset_uploaded',
        entityType: 'hero_asset',
        entityId: asset.id,
        metadata: { kind: asset.kind, name: asset.name, byteSize: stored.byteSize },
        ipAddress: actor.ipAddress,
      });

      return toDto(asset);
    } catch (error) {
      // Do not leave an orphaned file behind if the row could not be written.
      await this.uploads.deleteImage(stored.url);
      throw error;
    }
  }

  async update(id: string, dto: UpdateHeroAssetDto, actor: ActorContext): Promise<HeroAssetDto> {
    await this.mustExist(id);

    const asset = await this.prisma.heroAsset.update({
      where: { id },
      data: {
        name: dto.name,
        altText: dto.altText,
        focalPoint: dto.focalPoint,
        scrimStrength: dto.scrimStrength,
        showRings: dto.showRings,
        maskEdges: dto.maskEdges,
        scalePercent: dto.scalePercent,
        offsetYPercent: dto.offsetYPercent,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.asset_updated',
      entityType: 'hero_asset',
      entityId: id,
      metadata: { ...dto },
      ipAddress: actor.ipAddress,
    });

    return toDto(asset);
  }

  /**
   * Makes one asset live for its kind.
   *
   * Deactivate-then-activate in a single transaction, because a partial unique
   * index allows only one active row per kind: two statements would either
   * leave the hero without that piece or be refused outright.
   */
  async activate(id: string, actor: ActorContext): Promise<HeroAssetDto> {
    const existing = await this.mustExist(id);

    const [, asset] = await this.prisma.$transaction([
      this.prisma.heroAsset.updateMany({
        where: { kind: existing.kind, isActive: true, id: { not: id } },
        data: { isActive: false },
      }),
      this.prisma.heroAsset.update({ where: { id }, data: { isActive: true } }),
    ]);

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.asset_activated',
      entityType: 'hero_asset',
      entityId: id,
      metadata: { kind: asset.kind, name: asset.name },
      ipAddress: actor.ipAddress,
    });

    return toDto(asset);
  }

  async remove(id: string, actor: ActorContext): Promise<void> {
    const asset = await this.mustExist(id);

    if (asset.isActive) {
      throw new BadRequestException(
        'This image is live on the homepage. Activate another one before deleting it.',
      );
    }

    await this.prisma.heroAsset.delete({ where: { id } });
    await this.uploads.deleteImage(asset.imageUrl);

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.asset_deleted',
      entityType: 'hero_asset',
      entityId: id,
      metadata: { kind: asset.kind, name: asset.name },
      ipAddress: actor.ipAddress,
    });
  }

  /**
   * Attaches a 3D model to a garment, replacing any previous one.
   *
   * Only garments can carry a model: a backdrop is a photograph by
   * definition, and allowing one would quietly produce a hero that renders
   * nothing at all.
   */
  async attachModel(id: string, file: Buffer, actor: ActorContext): Promise<HeroAssetDto> {
    const existing = await this.mustExist(id);

    if (existing.kind !== HeroAssetKind.GARMENT) {
      throw new BadRequestException('Only a garment can have a 3D model.');
    }

    const stored = await this.uploads.saveModel(file);

    try {
      const asset = await this.prisma.heroAsset.update({
        where: { id },
        data: { modelUrl: stored.url, modelByteSize: stored.byteSize },
      });

      // Replacing a model orphans the old file; remove it only once the row
      // points at the new one.
      if (existing.modelUrl) await this.uploads.deleteImage(existing.modelUrl);

      await this.audit.record({
        actorId: actor.actorId,
        action: 'homepage.model_attached',
        entityType: 'hero_asset',
        entityId: id,
        metadata: { name: asset.name, byteSize: stored.byteSize },
        ipAddress: actor.ipAddress,
      });

      return toDto(asset);
    } catch (error) {
      await this.uploads.deleteImage(stored.url);
      throw error;
    }
  }

  /** Removes the model, falling the hero back to the garment's image. */
  async detachModel(id: string, actor: ActorContext): Promise<HeroAssetDto> {
    const existing = await this.mustExist(id);

    const asset = await this.prisma.heroAsset.update({
      where: { id },
      data: { modelUrl: null, modelByteSize: null },
    });

    if (existing.modelUrl) await this.uploads.deleteImage(existing.modelUrl);

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.model_removed',
      entityType: 'hero_asset',
      entityId: id,
      metadata: { name: asset.name },
      ipAddress: actor.ipAddress,
    });

    return toDto(asset);
  }

  private async mustExist(id: string): Promise<HeroAsset> {
    const asset = await this.prisma.heroAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException('Image not found');
    return asset;
  }
}

function toDto(asset: HeroAsset): HeroAssetDto {
  return {
    id: asset.id,
    kind: asset.kind,
    name: asset.name,
    imageUrl: asset.imageUrl,
    altText: asset.altText,
    isActive: asset.isActive,
    modelUrl: asset.modelUrl,
    modelByteSize: asset.modelByteSize,
    focalPoint: asset.focalPoint,
    scrimStrength: asset.scrimStrength,
    showRings: asset.showRings,
    maskEdges: asset.maskEdges,
    scalePercent: asset.scalePercent,
    offsetYPercent: asset.offsetYPercent,
    width: asset.width,
    height: asset.height,
    byteSize: asset.byteSize,
    createdAt: asset.createdAt.toISOString(),
  };
}

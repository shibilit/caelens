import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { HeroBackdrop } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import type {
  CreateHeroBackdropDto,
  HeroBackdropDto,
  UpdateHeroBackdropDto,
} from './dto/hero-backdrop.dto';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

@Injectable()
export class HeroBackdropService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly audit: AuditService,
  ) {}

  /** The backdrop the storefront should render, or null to use the bundled one. */
  async getActive(): Promise<HeroBackdropDto | null> {
    const backdrop = await this.prisma.heroBackdrop.findFirst({ where: { isActive: true } });
    return backdrop ? toDto(backdrop) : null;
  }

  async list(): Promise<HeroBackdropDto[]> {
    const rows = await this.prisma.heroBackdrop.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map(toDto);
  }

  async create(
    file: Buffer,
    dto: CreateHeroBackdropDto,
    actor: ActorContext,
  ): Promise<HeroBackdropDto> {
    const stored = await this.uploads.saveImage(file);

    try {
      const backdrop = await this.prisma.heroBackdrop.create({
        data: {
          name: dto.name,
          imageUrl: stored.url,
          focalPoint: dto.focalPoint ?? '50% 50%',
          scrimStrength: dto.scrimStrength ?? 70,
          altText: dto.altText ?? '',
          width: stored.width,
          height: stored.height,
          byteSize: stored.byteSize,
          contentType: stored.contentType,
          uploadedById: actor.actorId,
        },
      });

      await this.audit.record({
        actorId: actor.actorId,
        action: 'homepage.backdrop_uploaded',
        entityType: 'hero_backdrop',
        entityId: backdrop.id,
        metadata: { name: backdrop.name, byteSize: stored.byteSize },
        ipAddress: actor.ipAddress,
      });

      return toDto(backdrop);
    } catch (error) {
      // Do not leave an orphaned file behind if the row could not be written.
      await this.uploads.deleteImage(stored.url);
      throw error;
    }
  }

  async update(
    id: string,
    dto: UpdateHeroBackdropDto,
    actor: ActorContext,
  ): Promise<HeroBackdropDto> {
    await this.mustExist(id);

    const backdrop = await this.prisma.heroBackdrop.update({
      where: { id },
      data: {
        name: dto.name,
        focalPoint: dto.focalPoint,
        scrimStrength: dto.scrimStrength,
        altText: dto.altText,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.backdrop_updated',
      entityType: 'hero_backdrop',
      entityId: id,
      metadata: { ...dto },
      ipAddress: actor.ipAddress,
    });

    return toDto(backdrop);
  }

  /**
   * Makes one backdrop live.
   *
   * Deactivate-then-activate in a single transaction, because a partial unique
   * index allows only one active row: doing it in two statements would leave a
   * window where the storefront has no backdrop, or the write would be refused.
   */
  async activate(id: string, actor: ActorContext): Promise<HeroBackdropDto> {
    await this.mustExist(id);

    const [, backdrop] = await this.prisma.$transaction([
      this.prisma.heroBackdrop.updateMany({
        where: { isActive: true, id: { not: id } },
        data: { isActive: false },
      }),
      this.prisma.heroBackdrop.update({ where: { id }, data: { isActive: true } }),
    ]);

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.backdrop_activated',
      entityType: 'hero_backdrop',
      entityId: id,
      metadata: { name: backdrop.name },
      ipAddress: actor.ipAddress,
    });

    return toDto(backdrop);
  }

  async remove(id: string, actor: ActorContext): Promise<void> {
    const backdrop = await this.mustExist(id);

    if (backdrop.isActive) {
      throw new BadRequestException(
        'This backdrop is live on the homepage. Activate another one before deleting it.',
      );
    }

    await this.prisma.heroBackdrop.delete({ where: { id } });
    await this.uploads.deleteImage(backdrop.imageUrl);

    await this.audit.record({
      actorId: actor.actorId,
      action: 'homepage.backdrop_deleted',
      entityType: 'hero_backdrop',
      entityId: id,
      metadata: { name: backdrop.name },
      ipAddress: actor.ipAddress,
    });
  }

  private async mustExist(id: string): Promise<HeroBackdrop> {
    const backdrop = await this.prisma.heroBackdrop.findUnique({ where: { id } });
    if (!backdrop) throw new NotFoundException('Backdrop not found');
    return backdrop;
  }
}

function toDto(backdrop: HeroBackdrop): HeroBackdropDto {
  return {
    id: backdrop.id,
    name: backdrop.name,
    imageUrl: backdrop.imageUrl,
    focalPoint: backdrop.focalPoint,
    scrimStrength: backdrop.scrimStrength,
    altText: backdrop.altText,
    isActive: backdrop.isActive,
    width: backdrop.width,
    height: backdrop.height,
    byteSize: backdrop.byteSize,
    createdAt: backdrop.createdAt.toISOString(),
  };
}

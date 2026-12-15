import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { BannerPanel } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';

/** Left, middle, right. */
export const PANEL_POSITIONS = [1, 2, 3] as const;

interface ActorContext {
  actorId: string;
  ipAddress: string | null;
}

export interface BannerPanelDto {
  position: number;
  imageUrl: string;
  altText: string;
}

/**
 * The photographs in the home page banner.
 *
 * Each of the three places holds at most one. With none filled, the shop
 * keeps showing its film; with some, it shows those side by side.
 */
@Injectable()
export class BannerService {
  private readonly logger = new Logger(BannerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<BannerPanelDto[]> {
    const rows = await this.prisma.bannerPanel.findMany({ orderBy: { position: 'asc' } });
    return rows.map(toDto);
  }

  /**
   * Puts a photograph in a place, or changes its description.
   *
   * A new file replaces the old one, which is then deleted from storage. With
   * no file, the place must already hold one, and only its description moves.
   */
  async save(
    position: number,
    file: Buffer | undefined,
    altText: string | undefined,
    actor: ActorContext,
  ): Promise<BannerPanelDto> {
    this.assertPosition(position);

    const existing = await this.prisma.bannerPanel.findUnique({ where: { position } });

    if (!file) {
      if (!existing) throw new BadRequestException('Choose a photograph to upload.');

      const row = await this.prisma.bannerPanel.update({
        where: { position },
        data: { altText: altText ?? existing.altText },
      });

      await this.record('banner.panel_updated', row, actor);
      return toDto(row);
    }

    const stored = await this.uploads.saveImage(file);

    try {
      const row = await this.prisma.bannerPanel.upsert({
        where: { position },
        create: { position, imageUrl: stored.url, altText: altText ?? '' },
        update: { imageUrl: stored.url, altText: altText ?? existing?.altText ?? '' },
      });

      await this.record(existing ? 'banner.panel_replaced' : 'banner.panel_added', row, actor);
      // Only once the row points at the new file is the old one let go.
      if (existing) await this.discard(existing.imageUrl);

      return toDto(row);
    } catch (error) {
      // Do not leave an orphaned file behind if the row could not be written.
      await this.discard(stored.url);
      throw error;
    }
  }

  async remove(position: number, actor: ActorContext): Promise<{ deleted: boolean }> {
    this.assertPosition(position);

    const existing = await this.prisma.bannerPanel.findUnique({ where: { position } });
    if (!existing) throw new NotFoundException('There is no photograph in that place.');

    await this.prisma.bannerPanel.delete({ where: { position } });
    await this.discard(existing.imageUrl);
    await this.record('banner.panel_removed', existing, actor);

    return { deleted: true };
  }

  // -------------------------------------------------------------------------

  private assertPosition(position: number): void {
    if (!(PANEL_POSITIONS as readonly number[]).includes(position)) {
      throw new BadRequestException('The banner has three places: 1, 2 and 3.');
    }
  }

  /** A file that cannot be deleted costs a little storage, never the request. */
  private async discard(url: string): Promise<void> {
    try {
      await this.uploads.deleteImage(url);
    } catch (error) {
      this.logger.warn(
        `Could not delete ${url}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async record(action: string, row: BannerPanel, actor: ActorContext) {
    await this.audit.record({
      actorId: actor.actorId,
      action,
      entityType: 'banner_panel',
      entityId: row.id,
      metadata: { position: row.position },
      ipAddress: actor.ipAddress,
    });
  }
}

function toDto(row: BannerPanel): BannerPanelDto {
  return { position: row.position, imageUrl: row.imageUrl, altText: row.altText };
}

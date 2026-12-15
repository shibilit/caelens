import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Announcement } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { isLive, statesOf } from './announcement-rules';
import type {
  AnnouncementDto,
  CurrentAnnouncementDto,
  UpsertAnnouncementDto,
} from './dto/announcement.dto';

interface ActorContext {
  actorId: string;
  ipAddress: string | null;
}

/**
 * The line in the black strip above the header.
 *
 * Several can be set up ahead of time, each with its own dates. Only one shows
 * at a time: the newest that is switched on and inside its dates.
 */
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** What the shop shows right now, or null for nothing of its own. */
  async current(now = new Date()): Promise<CurrentAnnouncementDto | null> {
    const row = await this.prisma.announcement.findFirst({
      where: {
        isActive: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });

    return row && isLive(row, now) ? { message: row.message, linkUrl: row.linkUrl } : null;
  }

  async list(now = new Date()): Promise<AnnouncementDto[]> {
    const rows = await this.prisma.announcement.findMany({ orderBy: { createdAt: 'desc' } });
    const states = statesOf(rows, now);

    return rows.map((row) => toDto(row, states.get(row.id) ?? 'OFF'));
  }

  async create(dto: UpsertAnnouncementDto, actor: ActorContext): Promise<AnnouncementDto> {
    const data = this.validated(dto);
    const row = await this.prisma.announcement.create({ data });

    await this.record('announcement.created', row, actor);
    return this.one(row);
  }

  async update(
    id: string,
    dto: UpsertAnnouncementDto,
    actor: ActorContext,
  ): Promise<AnnouncementDto> {
    const existing = await this.prisma.announcement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Announcement not found');

    const row = await this.prisma.announcement.update({ where: { id }, data: this.validated(dto) });

    await this.record('announcement.updated', row, actor);
    return this.one(row);
  }

  async remove(id: string, actor: ActorContext): Promise<{ deleted: boolean }> {
    const existing = await this.prisma.announcement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Announcement not found');

    await this.prisma.announcement.delete({ where: { id } });
    await this.record('announcement.deleted', existing, actor);

    return { deleted: true };
  }

  // -------------------------------------------------------------------------

  private validated(dto: UpsertAnnouncementDto) {
    const startsAt = dto.startsAt ?? null;
    const endsAt = dto.endsAt ?? null;

    if (startsAt && endsAt && endsAt <= startsAt) {
      throw new BadRequestException('It has to end after it starts.');
    }

    return {
      message: dto.message,
      linkUrl: dto.linkUrl ?? null,
      isActive: dto.isActive,
      startsAt,
      endsAt,
    };
  }

  private async one(row: Announcement): Promise<AnnouncementDto> {
    const all = await this.list();
    return all.find((entry) => entry.id === row.id) ?? toDto(row, 'OFF');
  }

  private async record(action: string, row: Announcement, actor: ActorContext) {
    await this.audit.record({
      actorId: actor.actorId,
      action,
      entityType: 'announcement',
      entityId: row.id,
      metadata: { message: row.message },
      ipAddress: actor.ipAddress,
    });
  }
}

function toDto(row: Announcement, state: string): AnnouncementDto {
  return {
    id: row.id,
    message: row.message,
    linkUrl: row.linkUrl,
    isActive: row.isActive,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    state,
    createdAt: row.createdAt.toISOString(),
  };
}

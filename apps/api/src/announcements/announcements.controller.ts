import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { AnnouncementsService } from './announcements.service';
import {
  AnnouncementDto,
  CurrentAnnouncementResponseDto,
  UpsertAnnouncementDto,
} from './dto/announcement.dto';

@ApiTags('announcements')
@Controller('announcements')
@Public()
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get('current')
  @ApiOperation({ summary: 'The line in the strip above the header, while one is live' })
  @ApiOkResponse({ type: CurrentAnnouncementResponseDto })
  async current(): Promise<CurrentAnnouncementResponseDto> {
    return { announcement: await this.announcements.current() };
  }
}

@ApiTags('admin/announcements')
@Controller('admin/announcements')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminAnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  @ApiOperation({ summary: 'Every announcement, newest first, with where it stands' })
  @ApiOkResponse({ type: [AnnouncementDto] })
  async list(): Promise<AnnouncementDto[]> {
    return this.announcements.list();
  }

  @Post()
  @ApiOperation({ summary: 'Add an announcement' })
  @ApiOkResponse({ type: AnnouncementDto })
  async create(
    @Body() dto: UpsertAnnouncementDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<AnnouncementDto> {
    return this.announcements.create(dto, actorFrom(user, request));
  }

  @Put(':id')
  @ApiOperation({ summary: 'Change an announcement' })
  @ApiOkResponse({ type: AnnouncementDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertAnnouncementDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<AnnouncementDto> {
    return this.announcements.update(id, dto, actorFrom(user, request));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an announcement' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<{ deleted: boolean }> {
    return this.announcements.remove(id, actorFrom(user, request));
  }
}

function actorFrom(user: AuthenticatedUser, request: Request) {
  return { actorId: user.id, ipAddress: request.ip ?? null };
}

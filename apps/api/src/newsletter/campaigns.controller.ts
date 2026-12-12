import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { CampaignsService } from './campaigns.service';
import { CampaignDto, CampaignListDto, UpsertCampaignDto } from './dto/campaign.dto';

/** Writing is for staff; mailing the whole list is for an administrator. */
@ApiTags('admin/newsletter')
@Controller('admin/newsletter/campaigns')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminCampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @ApiOperation({ summary: 'Campaigns, newest first, with their delivery counts' })
  @ApiOkResponse({ type: CampaignListDto })
  async list(): Promise<CampaignListDto> {
    return this.campaigns.list();
  }

  @Post()
  @ApiOperation({ summary: 'Save a new draft' })
  @ApiOkResponse({ type: CampaignDto })
  async create(
    @Body() dto: UpsertCampaignDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<CampaignDto> {
    return this.campaigns.create(dto, actor(user, request));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a draft' })
  @ApiOkResponse({ type: CampaignDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertCampaignDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<CampaignDto> {
    return this.campaigns.update(id, dto, actor(user, request));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a draft' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<void> {
    await this.campaigns.remove(id, actor(user, request));
  }

  @Post(':id/test')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { ttl: 3_600_000, limit: 20 } })
  @ApiOperation({ summary: 'Email the campaign to yourself' })
  async test(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.campaigns.sendTest(id, user.email);
  }

  @Post(':id/send')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Mail a draft to every confirmed subscriber' })
  @ApiOkResponse({ type: CampaignDto })
  async send(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<CampaignDto> {
    return this.campaigns.send(id, actor(user, request));
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Try the failed deliveries again' })
  @ApiOkResponse({ type: CampaignDto })
  async retry(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<CampaignDto> {
    return this.campaigns.retryFailed(id, actor(user, request));
  }
}

function actor(user: AuthenticatedUser, request: Request) {
  return { actorId: user.id, ipAddress: request.ip ?? null };
}

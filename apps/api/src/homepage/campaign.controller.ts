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
import { UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { CampaignService } from './campaign.service';
import {
  ActiveCampaignDto,
  CreateOverrideDto,
  CreateScheduleDto,
  SetCampaignStatusDto,
  UpdateRotationDto,
  UpsertCampaignDto,
  UpsertThemeDto,
} from './dto/campaign.dto';

@ApiTags('homepage')
@Controller('homepage')
export class CampaignPublicController {
  constructor(private readonly campaigns: CampaignService) {}

  @Public()
  @Get('active-campaign')
  @ApiOperation({ summary: 'The campaign the homepage is showing, and why' })
  @ApiOkResponse({ type: ActiveCampaignDto })
  async active(): Promise<ActiveCampaignDto> {
    return this.campaigns.active();
  }

  /**
   * Declared before `campaigns/:slug`: Nest matches in declaration order, so a
   * dynamic segment would otherwise swallow "rail".
   */
  @Public()
  @Get('campaigns/rail')
  @ApiOperation({ summary: 'Published campaigns for the hero slide rail' })
  @ApiOkResponse({ type: [ActiveCampaignDto] })
  async rail(): Promise<ActiveCampaignDto[]> {
    return this.campaigns.publishedForRail();
  }

  @Public()
  @Get('campaigns/:slug')
  @ApiOperation({ summary: 'One published campaign' })
  @ApiOkResponse({ type: ActiveCampaignDto })
  async bySlug(@Param('slug') slug: string): Promise<ActiveCampaignDto> {
    return this.campaigns.bySlug(slug);
  }
}

@ApiTags('admin/homepage')
@Controller('admin/homepage')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class CampaignAdminController {
  constructor(private readonly campaigns: CampaignService) {}

  // --- Campaigns -----------------------------------------------------------

  @Get('campaigns')
  @ApiOperation({ summary: 'Every campaign except archived ones' })
  async list() {
    return this.campaigns.list();
  }

  @Post('campaigns')
  @ApiOperation({ summary: 'Create a campaign' })
  async create(
    @Body() dto: UpsertCampaignDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.campaigns.create(dto, actorFrom(user, request));
  }

  @Patch('campaigns/:id')
  @ApiOperation({ summary: 'Update a campaign' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertCampaignDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.campaigns.update(id, dto, actorFrom(user, request));
  }

  @Post('campaigns/:id/status')
  @ApiOperation({ summary: 'Publish, pause or archive' })
  async setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetCampaignStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.campaigns.setStatus(id, dto.status, actorFrom(user, request));
  }

  // --- Schedules -----------------------------------------------------------

  @Post('campaigns/:id/schedules')
  @ApiOperation({ summary: 'Give a campaign a window' })
  async addSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateScheduleDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.campaigns.addSchedule(id, dto, actorFrom(user, request));
  }

  @Delete('schedules/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a window' })
  async removeSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    await this.campaigns.removeSchedule(id, actorFrom(user, request));
  }

  // --- Overrides -----------------------------------------------------------

  @Get('overrides/active')
  @ApiOperation({ summary: 'The pin in force now, if any' })
  async activeOverride() {
    return this.campaigns.activeOverride();
  }

  @Post('overrides')
  @ApiOperation({ summary: 'Pin a campaign until a given time' })
  async createOverride(
    @Body() dto: CreateOverrideDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.campaigns.createOverride(dto, actorFrom(user, request));
  }

  @Delete('overrides/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Lift a pin early' })
  async cancelOverride(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    await this.campaigns.cancelOverride(id, actorFrom(user, request));
  }

  // --- Rotation, history, themes -------------------------------------------

  @Get('rotation')
  @ApiOperation({ summary: 'How rotation is configured' })
  async rotation() {
    return this.campaigns.rotationSettings();
  }

  @Patch('rotation')
  @ApiOperation({ summary: 'Change how rotation behaves' })
  async updateRotation(
    @Body() dto: UpdateRotationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.campaigns.updateRotation(dto, actorFrom(user, request));
  }

  @Get('history')
  @ApiOperation({ summary: 'What the homepage has shown, and why' })
  async history() {
    return this.campaigns.history();
  }

  @Get('themes')
  @ApiOperation({ summary: 'Scene themes' })
  async themes() {
    return this.campaigns.themes();
  }

  @Post('themes')
  @ApiOperation({ summary: 'Create a scene theme' })
  async createTheme(
    @Body() dto: UpsertThemeDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.campaigns.createTheme(dto, actorFrom(user, request));
  }
}

function actorFrom(user: AuthenticatedUser, request: Request) {
  return { actorId: user.id, ipAddress: request.ip ?? null };
}

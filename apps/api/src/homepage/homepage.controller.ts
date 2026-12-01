import {
  BadRequestException,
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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import {
  CreateHeroBackdropDto,
  HeroBackdropDto,
  UpdateHeroBackdropDto,
} from './dto/hero-backdrop.dto';
import { HeroBackdropService } from './hero-backdrop.service';

@ApiTags('homepage')
@Controller('homepage')
export class HomepageController {
  constructor(private readonly backdrops: HeroBackdropService) {}

  @Public()
  @Get('backdrop')
  @ApiOperation({ summary: 'The hero backdrop currently live on the homepage' })
  @ApiOkResponse({ type: HeroBackdropDto, description: 'Null when none has been set.' })
  async active(): Promise<HeroBackdropDto | null> {
    return this.backdrops.getActive();
  }
}

@ApiTags('admin/homepage')
@Controller('admin/homepage/backdrops')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminHomepageController {
  constructor(private readonly backdrops: HeroBackdropService) {}

  @Get()
  @ApiOperation({ summary: 'Every backdrop in the library' })
  @ApiOkResponse({ type: [HeroBackdropDto] })
  async list(): Promise<HeroBackdropDto[]> {
    return this.backdrops.list();
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CreateHeroBackdropDto })
  @ApiOperation({ summary: 'Upload a backdrop into the library' })
  // Memory storage: the file is validated by its magic bytes before anything
  // is written, so nothing untrusted ever lands on disk.
  @UseInterceptors(FileInterceptor('file'))
  async create(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateHeroBackdropDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<HeroBackdropDto> {
    if (!file?.buffer) {
      throw new BadRequestException('Choose an image to upload');
    }

    return this.backdrops.create(file.buffer, dto, {
      actorId: user.id,
      ipAddress: request.ip ?? null,
    });
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a backdrop or adjust its framing' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHeroBackdropDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<HeroBackdropDto> {
    return this.backdrops.update(id, dto, { actorId: user.id, ipAddress: request.ip ?? null });
  }

  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Put this backdrop live on the homepage' })
  async activate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<HeroBackdropDto> {
    return this.backdrops.activate(id, { actorId: user.id, ipAddress: request.ip ?? null });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a backdrop that is not live' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<void> {
    await this.backdrops.remove(id, { actorId: user.id, ipAddress: request.ip ?? null });
  }
}

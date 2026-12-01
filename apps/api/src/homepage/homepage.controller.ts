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
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { HeroAssetKind, UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import {
  CreateHeroAssetDto,
  HeroAssetDto,
  HeroCompositionDto,
  UpdateHeroAssetDto,
} from './dto/hero-asset.dto';
import { HeroAssetService } from './hero-asset.service';

@ApiTags('homepage')
@Controller('homepage')
export class HomepageController {
  constructor(private readonly assets: HeroAssetService) {}

  @Public()
  @Get('hero')
  @ApiOperation({ summary: 'The backdrop and garment currently live on the homepage' })
  @ApiOkResponse({ type: HeroCompositionDto, description: 'A null means use the bundled asset.' })
  async hero(): Promise<HeroCompositionDto> {
    return this.assets.getComposition();
  }
}

@ApiTags('admin/homepage')
@Controller('admin/homepage/assets')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminHomepageController {
  constructor(private readonly assets: HeroAssetService) {}

  @Get()
  @ApiOperation({ summary: 'The hero image library' })
  @ApiQuery({ name: 'kind', enum: HeroAssetKind, required: false })
  @ApiOkResponse({ type: [HeroAssetDto] })
  async list(@Query('kind') kind?: HeroAssetKind): Promise<HeroAssetDto[]> {
    if (kind && !Object.values(HeroAssetKind).includes(kind)) {
      throw new BadRequestException('Unknown kind');
    }

    return this.assets.list(kind);
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CreateHeroAssetDto })
  @ApiOperation({ summary: 'Upload a backdrop or a garment' })
  // Memory storage: the file is validated by its magic bytes before anything
  // is written, so nothing untrusted ever lands on disk.
  @UseInterceptors(FileInterceptor('file'))
  async create(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateHeroAssetDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<HeroAssetDto> {
    if (!file?.buffer) {
      throw new BadRequestException('Choose an image to upload');
    }

    return this.assets.create(file.buffer, dto, {
      actorId: user.id,
      ipAddress: request.ip ?? null,
    });
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename an image or adjust how it is displayed' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHeroAssetDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<HeroAssetDto> {
    return this.assets.update(id, dto, { actorId: user.id, ipAddress: request.ip ?? null });
  }

  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Put this image live on the homepage' })
  async activate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<HeroAssetDto> {
    return this.assets.activate(id, { actorId: user.id, ipAddress: request.ip ?? null });
  }

  @Post(':id/model')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Attach a glTF binary to a garment' })
  @UseInterceptors(FileInterceptor('file'))
  async attachModel(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<HeroAssetDto> {
    if (!file?.buffer) throw new BadRequestException('Choose a .glb file to upload');

    return this.assets.attachModel(id, file.buffer, {
      actorId: user.id,
      ipAddress: request.ip ?? null,
    });
  }

  @Delete(':id/model')
  @ApiOperation({ summary: 'Remove the 3D model, falling back to the image' })
  async detachModel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<HeroAssetDto> {
    return this.assets.detachModel(id, { actorId: user.id, ipAddress: request.ip ?? null });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an image that is not live' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<void> {
    await this.assets.remove(id, { actorId: user.id, ipAddress: request.ip ?? null });
  }
}

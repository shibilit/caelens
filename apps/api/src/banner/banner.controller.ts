import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Put,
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
import { BannerService } from './banner.service';
import { BannerPanelResponseDto, SaveBannerPanelDto } from './dto/banner.dto';

@ApiTags('banner')
@Controller('banner')
@Public()
export class BannerController {
  constructor(private readonly banner: BannerService) {}

  @Get()
  @ApiOperation({ summary: 'The photographs in the home page banner, left to right' })
  @ApiOkResponse({ type: [BannerPanelResponseDto] })
  async list(): Promise<BannerPanelResponseDto[]> {
    return this.banner.list();
  }
}

@ApiTags('admin/banner')
@Controller('admin/banner')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminBannerController {
  constructor(private readonly banner: BannerService) {}

  @Get()
  @ApiOperation({ summary: 'The photographs now in the banner' })
  @ApiOkResponse({ type: [BannerPanelResponseDto] })
  async list(): Promise<BannerPanelResponseDto[]> {
    return this.banner.list();
  }

  @Put(':position')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SaveBannerPanelDto })
  @ApiOperation({ summary: 'Put a photograph in a place, or change its description' })
  // Memory storage: the file is checked by its own bytes before anything is
  // written, so nothing untrusted ever lands on disk.
  @UseInterceptors(FileInterceptor('file'))
  async save(
    @Param('position', ParseIntPipe) position: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: SaveBannerPanelDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<BannerPanelResponseDto> {
    if (file && !file.buffer) throw new BadRequestException('Choose an image to upload');

    return this.banner.save(position, file?.buffer, dto.altText, {
      actorId: user.id,
      ipAddress: request.ip ?? null,
    });
  }

  @Delete(':position')
  @ApiOperation({ summary: 'Take the photograph out of a place' })
  async remove(
    @Param('position', ParseIntPipe) position: number,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<{ deleted: boolean }> {
    return this.banner.remove(position, { actorId: user.id, ipAddress: request.ip ?? null });
  }
}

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
import { CouponsService } from './coupons.service';
import { CouponDto, FeaturedCouponResponseDto, UpsertCouponDto } from './dto/coupon.dto';

/**
 * The one coupon the storefront may advertise. Every other code stays
 * unlisted: a shopper learns it from wherever the shop chose to share it.
 */
@ApiTags('coupons')
@Controller('coupons')
@Public()
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get('featured')
  @ApiOperation({ summary: 'The coupon on the homepage banner, while it is live' })
  @ApiOkResponse({ type: FeaturedCouponResponseDto })
  async featured(): Promise<FeaturedCouponResponseDto> {
    return { coupon: await this.coupons.featured() };
  }
}

/**
 * Coupons, for staff. Customers never reach these: they only ever send a
 * code with a quote or an order, and the server decides what it is worth.
 */
@ApiTags('admin/coupons')
@Controller('admin/coupons')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  @ApiOperation({ summary: 'Every coupon, with how often it has been used' })
  @ApiOkResponse({ type: [CouponDto] })
  async list(): Promise<CouponDto[]> {
    return this.coupons.list();
  }

  @Post()
  @ApiOperation({ summary: 'Create a coupon' })
  @ApiOkResponse({ type: CouponDto })
  async create(
    @Body() dto: UpsertCouponDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<CouponDto> {
    return this.coupons.create(dto, actorFrom(user, request));
  }

  @Put(':id')
  @ApiOperation({ summary: 'Replace a coupon’s terms' })
  @ApiOkResponse({ type: CouponDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertCouponDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<CouponDto> {
    return this.coupons.update(id, dto, actorFrom(user, request));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an unused coupon, or switch off a used one' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<{ deleted: boolean }> {
    return this.coupons.remove(id, actorFrom(user, request));
  }
}

function actorFrom(user: AuthenticatedUser, request: Request) {
  return { actorId: user.id, ipAddress: request.ip ?? null };
}

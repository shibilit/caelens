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
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { DeliveryQuoteDto, UpsertShippingZoneDto } from './dto/shipping.dto';
import { ShippingService } from './shipping.service';

@ApiTags('shipping')
@Controller('shipping')
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  /**
   * Answers "do you deliver to me, and what does it cost" before a shopper
   * has committed to anything — the PIN-code check of PRD §4.6.
   */
  @Public()
  @Get('quote')
  @ApiOperation({ summary: 'Delivery cost and estimate for a PIN code' })
  @ApiQuery({ name: 'postalCode', example: '560001' })
  @ApiOkResponse({ type: DeliveryQuoteDto })
  async quote(@Query('postalCode') postalCode: string): Promise<DeliveryQuoteDto> {
    return this.shipping.quote((postalCode ?? '').trim());
  }

  @Public()
  @Get('zones')
  @ApiOperation({ summary: 'Delivery charges and times, for the shipping policy' })
  async zones() {
    return this.shipping.publicZones();
  }
}

@ApiTags('admin/shipping')
@Controller('admin/shipping')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get('zones')
  @ApiOperation({ summary: 'Every delivery zone' })
  async list() {
    return this.shipping.list();
  }

  @Post('zones')
  @ApiOperation({ summary: 'Create a delivery zone' })
  async create(
    @Body() dto: UpsertShippingZoneDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.shipping.create(dto, actorFrom(user, request));
  }

  @Patch('zones/:id')
  @ApiOperation({ summary: 'Update a delivery zone' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertShippingZoneDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.shipping.update(id, dto, actorFrom(user, request));
  }

  @Delete('zones/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a delivery zone' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    await this.shipping.remove(id, actorFrom(user, request));
  }
}

function actorFrom(user: AuthenticatedUser, request: Request) {
  return { actorId: user.id, ipAddress: request.ip ?? null };
}

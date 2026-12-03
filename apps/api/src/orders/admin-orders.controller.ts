import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { OrderStatus, PaymentStatus, UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { AdminOrdersService } from './admin-orders.service';
import {
  AddOrderNoteDto,
  CancelOrderDto,
  RecordCodCollectionDto,
  UpdateOrderStatusDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

@ApiTags('admin/orders')
@Controller('admin/orders')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminOrdersController {
  constructor(
    private readonly admin: AdminOrdersService,
    private readonly orders: OrdersService,
  ) {}

  /**
   * Declared before `:id`, so Nest does not read "counts" as an order id.
   */
  @Get('counts')
  @ApiOperation({ summary: 'How many orders are in each state' })
  async counts() {
    return this.admin.counts();
  }

  @Get()
  @ApiOperation({ summary: 'Orders, newest first' })
  @ApiQuery({ name: 'q', required: false, description: 'Number, email, phone or name' })
  @ApiQuery({ name: 'status', required: false, enum: OrderStatus })
  @ApiQuery({ name: 'paymentStatus', required: false, enum: PaymentStatus })
  @ApiQuery({ name: 'page', required: false })
  async list(
    @Query('q') q?: string,
    @Query('status') status?: OrderStatus,
    @Query('paymentStatus') paymentStatus?: PaymentStatus,
    @Query('page') page?: string,
  ) {
    return this.admin.list({
      q: q?.trim() || undefined,
      // Unknown values are ignored rather than rejected: a stale bookmark
      // should show the order list, not an error.
      status: status && status in OrderStatus ? status : undefined,
      paymentStatus: paymentStatus && paymentStatus in PaymentStatus ? paymentStatus : undefined,
      page: page ? Number.parseInt(page, 10) || 1 : 1,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'One order in full' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.get(id);
  }

  @Post(':id/status')
  @ApiOperation({ summary: 'Move an order along' })
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.orders.updateStatus(id, dto.status, dto.note, actorFrom(user, request));
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel an order and release its stock' })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.orders.cancelAsStaff(id, dto.reason, actorFrom(user, request));
  }

  @Post(':id/cod-collected')
  @ApiOperation({ summary: 'Record cash collected on delivery' })
  async recordCod(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordCodCollectionDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.orders.recordCodCollection(id, dto.amountPaise, dto.note, actorFrom(user, request));
  }

  @Post(':id/notes')
  @ApiOperation({ summary: 'Add a note to the order timeline' })
  async addNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddOrderNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.admin.addNote(id, dto, user.id);
  }
}

function actorFrom(user: AuthenticatedUser, request: Request) {
  return { actorId: user.id, ipAddress: request.ip ?? null };
}

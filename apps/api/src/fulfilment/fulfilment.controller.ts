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
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PayableStatus, ReturnStatus, UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequiresRecentAuth } from '../common/decorators/recent-auth.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { DispatchService } from './dispatch.service';
import {
  AdjustPayableDto,
  ApproveReturnDto,
  ConfirmDispatchDto,
  CreateDispatchDto,
  HoldPayableDto,
  ReceiveReturnDto,
  RecordShipmentEventDto,
  RejectDispatchDto,
  RejectReturnDto,
  RequestReturnDto,
  SettlePayablesDto,
  ShipDispatchDto,
  UpsertSupplierDto,
  UpsertSupplierProductDto,
} from './dto/fulfilment.dto';
import { PayablesService } from './payables.service';
import { ReturnsService } from './returns.service';
import { SuppliersService } from './suppliers.service';

function actorFrom(user: AuthenticatedUser, request: Request) {
  return { actorId: user.id, ipAddress: request.ip ?? null };
}

/** Suppliers and their prices. */
@ApiTags('admin/suppliers')
@Controller('admin/suppliers')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminSuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @ApiOperation({ summary: 'Every supplier' })
  async list() {
    return this.suppliers.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'One supplier, with what it supplies' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return this.suppliers.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Add a supplier' })
  async create(
    @Body() dto: UpsertSupplierDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.suppliers.create(dto, actorFrom(user, request));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a supplier' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertSupplierDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.suppliers.update(id, dto, actorFrom(user, request));
  }

  @Post(':id/prices')
  @ApiOperation({ summary: 'Set what a supplier charges for a variant' })
  async setPrice(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertSupplierProductDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.suppliers.setPrice(id, dto, actorFrom(user, request));
  }

  @Delete(':id/prices/:variantId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop supplying a variant' })
  async removePrice(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    await this.suppliers.removePrice(id, variantId, actorFrom(user, request));
  }
}

/** Dispatch requests and the parcels they become. */
@ApiTags('admin/fulfilment')
@Controller('admin/fulfilment')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminFulfilmentController {
  constructor(
    private readonly dispatch: DispatchService,
    private readonly suppliers: SuppliersService,
    private readonly payables: PayablesService,
  ) {}

  /**
   * Declared before the `:id` routes so "payables" and "settlements" are not
   * read as ids.
   */
  @Get('payables')
  @ApiOperation({ summary: 'What CAELENS owes, and whether it is payable yet' })
  @ApiQuery({ name: 'supplierId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: PayableStatus })
  async listPayables(
    @Query('supplierId') supplierId?: string,
    @Query('status') status?: PayableStatus,
  ) {
    return this.payables.list({
      supplierId,
      status: status && status in PayableStatus ? status : undefined,
    });
  }

  @Get('payables/summary')
  @ApiOperation({ summary: 'Totals per supplier' })
  async payableSummary() {
    return this.payables.summary();
  }

  @Get('settlements')
  @ApiOperation({ summary: 'Payment runs to suppliers' })
  async settlements(@Query('supplierId') supplierId?: string) {
    return this.payables.settlements(supplierId);
  }

  @RequiresRecentAuth()
  @Post('settlements')
  @ApiOperation({ summary: 'Record a payment to a supplier' })
  async settle(
    @Body() dto: SettlePayablesDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.payables.settle(dto, actorFrom(user, request));
  }

  @RequiresRecentAuth()
  @Post('payables/:id/hold')
  @ApiOperation({ summary: 'Withhold a payable' })
  async hold(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HoldPayableDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.payables.hold(id, dto.reason, actorFrom(user, request));
  }

  @RequiresRecentAuth()
  @Post('payables/:id/release')
  @ApiOperation({ summary: 'Lift a hold' })
  async release(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.payables.release(id, actorFrom(user, request));
  }

  @RequiresRecentAuth()
  @Patch('payables/:id')
  @ApiOperation({ summary: 'Adjust what is owed' })
  async adjust(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustPayableDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.payables.adjust(id, dto, actorFrom(user, request));
  }

  // --- Dispatch ------------------------------------------------------------

  @Get('orders/:orderId/unpriced')
  @ApiOperation({ summary: 'Items on an order this supplier has no price for' })
  @ApiQuery({ name: 'supplierId', required: true })
  async unpriced(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Query('supplierId') supplierId: string,
  ) {
    return this.suppliers.unpricedForOrder(orderId, supplierId);
  }

  @Post('orders/:orderId/dispatch')
  @ApiOperation({ summary: 'Ask a supplier to send an order' })
  async createDispatch(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CreateDispatchDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.dispatch.create(orderId, dto, actorFrom(user, request));
  }

  @Post('dispatches/:id/confirm')
  @ApiOperation({ summary: 'The supplier has confirmed it' })
  async confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmDispatchDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.dispatch.confirm(id, dto, actorFrom(user, request));
  }

  @Post('dispatches/:id/packed')
  @ApiOperation({ summary: 'The supplier has packed it' })
  async packed(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.dispatch.markPacked(id, actorFrom(user, request));
  }

  @Post('dispatches/:id/reject')
  @ApiOperation({ summary: 'The supplier cannot fulfil it' })
  async reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectDispatchDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.dispatch.reject(id, dto.reason, actorFrom(user, request));
  }

  @Post('dispatches/:id/ship')
  @ApiOperation({ summary: 'Handed to the courier — commits stock and opens a payable' })
  async ship(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ShipDispatchDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.dispatch.ship(id, dto, actorFrom(user, request));
  }

  @Post('shipments/:id/events')
  @ApiOperation({ summary: 'Record a tracking update' })
  async recordEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordShipmentEventDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.dispatch.recordEvent(id, dto, actorFrom(user, request));
  }
}

/** Returns, for staff. */
@ApiTags('admin/returns')
@Controller('admin/returns')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  @ApiOperation({ summary: 'Returns, oldest first within each state' })
  @ApiQuery({ name: 'status', required: false, enum: ReturnStatus })
  async list(@Query('status') status?: ReturnStatus) {
    return this.returns.list(status && status in ReturnStatus ? status : undefined);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One return in full' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return this.returns.get(id);
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Agree to the return and what it is worth' })
  async approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveReturnDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.returns.approve(id, dto, actorFrom(user, request));
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Turn it down, with a reason' })
  async reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectReturnDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.returns.reject(id, dto.reason, actorFrom(user, request));
  }

  @Post(':id/in-transit')
  @ApiOperation({ summary: 'The customer has sent it back' })
  async inTransit(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.returns.markInTransit(id, actorFrom(user, request));
  }

  @Post(':id/receive')
  @ApiOperation({ summary: 'It arrived — record the condition of each item' })
  async receive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceiveReturnDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.returns.receive(id, dto, actorFrom(user, request));
  }

  @RequiresRecentAuth()
  @Post(':id/resolve')
  @ApiOperation({ summary: 'Close it — restock what is good and refund' })
  async resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.returns.resolve(id, actorFrom(user, request));
  }
}

/** Returns, for the customer who is asking for one. */
@ApiTags('returns')
@Controller('returns')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  @ApiOperation({ summary: 'Your returns' })
  async mine(@CurrentUser() user: AuthenticatedUser) {
    return this.returns.listForUser(user.id);
  }

  @Post('orders/:orderNumber')
  @ApiOperation({ summary: 'Ask to return part of an order' })
  async request(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderNumber') orderNumber: string,
    @Body() dto: RequestReturnDto,
  ) {
    return this.returns.request(user.id, orderNumber.trim().toUpperCase(), dto);
  }
}

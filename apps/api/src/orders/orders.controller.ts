import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';

import { CurrentUser, OptionalUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { CheckoutService } from './checkout.service';
import {
  CancelOrderDto,
  CheckoutQuoteDto,
  CheckoutQuoteRequestDto,
  OrderDto,
  OrderSummaryDto,
  PlaceOrderDto,
  TrackOrderDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

@ApiTags('checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly config: ConfigService,
  ) {}

  /** True once the payment provider's keys are in place. */
  private get onlinePayments(): boolean {
    return Boolean(this.config.get('RAZORPAY_KEY_ID') && this.config.get('RAZORPAY_KEY_SECRET'));
  }

  @Public()
  @Get('options')
  @ApiOperation({ summary: 'What checkout can offer at the moment' })
  options() {
    return { onlinePayments: this.onlinePayments };
  }

  /**
   * Prices a bag.
   *
   * Public and safe to call as often as the checkout page likes — it reads,
   * reserves nothing and changes nothing. A signed-in caller gets the same
   * answer as a guest; who is buying does not change what things cost.
   */
  @Public()
  @Post('quote')
  @ApiOperation({ summary: 'Price a bag, with delivery and any changes to it' })
  @ApiOkResponse({ type: CheckoutQuoteDto })
  async quote(@Body() dto: CheckoutQuoteRequestDto): Promise<CheckoutQuoteDto> {
    const quote = await this.checkout.quote(dto.items, {
      postalCode: dto.postalCode,
      paymentMethod: dto.paymentMethod,
      couponCode: dto.couponCode,
      deliverySpeed: dto.deliverySpeed,
    });

    return { ...quote, onlinePayments: this.onlinePayments };
  }
}

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /**
   * Places an order, for a customer or a guest.
   *
   * One endpoint for both (PRD §4.6): a valid session files the order against
   * the account, and its absence makes it a guest order with a tracking token.
   * Checking out never creates an account.
   */
  @Public()
  @Post()
  // Tighter than the default: placing orders is the most expensive thing an
  // anonymous caller can ask this API to do.
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Place an order' })
  @ApiOkResponse({ type: OrderDto })
  async place(
    @Body() dto: PlaceOrderDto,
    @OptionalUser() user: AuthenticatedUser | null,
    @Req() request: Request,
  ): Promise<OrderDto> {
    return this.orders.place(dto, user?.id ?? null, { ipAddress: request.ip ?? null });
  }

  @Get()
  @ApiOperation({ summary: 'Your orders' })
  @ApiOkResponse({ type: [OrderSummaryDto] })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<OrderSummaryDto[]> {
    return this.orders.listForUser(user.id);
  }

  /**
   * Finds a guest order from its number and the email it was sent to.
   *
   * Rate-limited hard: the pair is the only thing protecting it, so it must
   * not be searchable.
   */
  @Public()
  @Post('track')
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @ApiOperation({ summary: 'Look up an order by number and email' })
  @ApiOkResponse({ type: OrderDto })
  async track(@Body() dto: TrackOrderDto): Promise<OrderDto> {
    return this.orders.trackByEmail(dto.orderNumber, dto.contactEmail);
  }

  /** The link on a guest's confirmation page. */
  @Public()
  @Get('tracked')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'An order from its tracking token' })
  @ApiOkResponse({ type: OrderDto })
  async tracked(@Query('token') token: string): Promise<OrderDto> {
    return this.orders.trackByToken((token ?? '').trim());
  }

  /** Lets a guest stop an order from the link on their confirmation page. */
  @Public()
  @Post('tracked/cancel')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Cancel a guest order using its tracking token' })
  @ApiOkResponse({ type: OrderDto })
  async cancelTracked(
    @Query('token') token: string,
    @Body() dto: CancelOrderDto,
  ): Promise<OrderDto> {
    return this.orders.cancelByToken((token ?? '').trim(), dto.reason);
  }

  @Get(':orderNumber')
  @ApiOperation({ summary: 'One of your orders' })
  @ApiOkResponse({ type: OrderDto })
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderNumber') orderNumber: string,
  ): Promise<OrderDto> {
    return this.orders.getForUser(user.id, orderNumber.trim().toUpperCase());
  }

  @Post(':orderNumber/cancel')
  @ApiOperation({ summary: 'Cancel one of your orders' })
  @ApiOkResponse({ type: OrderDto })
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderNumber') orderNumber: string,
    @Body() dto: CancelOrderDto,
  ): Promise<OrderDto> {
    return this.orders.cancelAsCustomer(user.id, orderNumber.trim().toUpperCase(), dto.reason);
  }
}

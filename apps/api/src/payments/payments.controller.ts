import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser, OptionalUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequiresRecentAuth } from '../common/decorators/recent-auth.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import {
  CheckoutSessionDto,
  ConfirmPaymentDto,
  RefundDto,
  StartPaymentDto,
} from './dto/payment.dto';
import { PaymentsService } from './payments.service';
import { WebhooksService } from './webhooks.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /**
   * Opens a gateway order so the browser can bring up Checkout.
   *
   * Public, because a guest pays for their own order too. A signed-in customer
   * may open their own orders. A guest must show the order is theirs with the
   * token from their link or the email it was placed with; the order number
   * alone is not enough, because order numbers can be guessed.
   */
  @Public()
  @Post('checkout-session')
  // Tighter than it was: an order number plus an email is all it takes to
  // open a payment, so guesses must stay expensive.
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Start paying for an order' })
  @ApiOkResponse({ type: CheckoutSessionDto })
  async start(
    @Body() dto: StartPaymentDto,
    @OptionalUser() user: AuthenticatedUser | null,
  ): Promise<CheckoutSessionDto> {
    return this.payments.startCheckout(dto.orderNumber.trim().toUpperCase(), user?.id ?? null, {
      trackingToken: dto.trackingToken,
      contactEmail: dto.contactEmail,
    });
  }

  /**
   * The browser reporting back from Checkout.
   *
   * Convenience, not authority: it lets the confirmation page say "paid"
   * without waiting for a webhook. The signature is still verified and the
   * figures still come from the gateway's API, and if this request never
   * arrives the webhook settles the order anyway.
   */
  /**
   * "I have paid — check it."
   *
   * For the customer whose payment went through but whose order still says
   * unpaid: the browser closed, the connection dropped, or the webhook has not
   * come yet. They prove the order is theirs exactly as they do to start a
   * payment, and the server asks the gateway what happened. It cannot be used
   * to mark an order paid: only the gateway's own answer can do that.
   */
  @Public()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  // Each press asks the gateway a question, so it is limited like starting one.
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Check with the payment provider whether an order has been paid' })
  async verify(@Body() dto: StartPaymentDto, @OptionalUser() user: AuthenticatedUser | null) {
    return this.payments.verifyForCustomer(dto.orderNumber.trim().toUpperCase(), user?.id ?? null, {
      trackingToken: dto.trackingToken,
      contactEmail: dto.contactEmail,
    });
  }

  @Public()
  @Post('confirm')
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @ApiOperation({ summary: 'Verify a completed Checkout payment' })
  async confirm(@Body() dto: ConfirmPaymentDto) {
    return this.payments.confirmFromCheckout({
      razorpayPaymentId: dto.razorpayPaymentId,
      razorpaySignature: dto.razorpaySignature,
      orderNumber: dto.orderNumber.trim().toUpperCase(),
    });
  }
}

@ApiTags('admin/payments')
@Controller('admin/payments')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Asks the gateway about an order that looks unpaid, and applies the answer. */
  @Post('orders/:id/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check an order against the payment provider' })
  async verify(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.payments.verifyForStaff(id, {
      actorId: user.id,
      ipAddress: request.ip ?? null,
    });
  }

  @RequiresRecentAuth()
  @Post('orders/:id/refund')
  @ApiOperation({ summary: 'Refund a captured payment' })
  async refund(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RefundDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.payments.refund(
      id,
      { amountPaise: dto.amountPaise, reason: dto.reason },
      { actorId: user.id, ipAddress: request.ip ?? null },
    );
  }
}

/**
 * Razorpay's webhook endpoint.
 *
 * Separate from the rest because it answers to the gateway, not to a person.
 * It is `@Public` — there is no session — and its authentication *is* the
 * signature over the raw body, which is why `rawBody: true` is set when the
 * application is created.
 */
@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Public()
  @Post('razorpay')
  @HttpCode(HttpStatus.OK)
  // Razorpay retries with back-off for 24 hours and expects a 2XX within five
  // seconds, so the default throttle would turn a burst of retries into a
  // disabled webhook. The signature check is the real gate here.
  @Throttle({ default: { ttl: 60_000, limit: 600 } })
  @ApiExcludeEndpoint()
  async razorpay(
    @Req() request: Request & { rawBody?: Buffer },
    @Headers('x-razorpay-signature') signature?: string,
    @Headers('x-razorpay-event-id') eventId?: string,
  ) {
    const outcome = await this.webhooks.handleRazorpay({
      rawBody: request.rawBody,
      signature,
      eventId,
    });

    if (!outcome.accepted) {
      // 401 rather than 400: the body may be perfectly well-formed, it just
      // is not from Razorpay as far as we can tell.
      throw new UnauthorizedException('Signature verification failed');
    }

    // A flat acknowledgement. The gateway only needs to know we have it, and
    // telling it anything about our processing would be telling the internet.
    return { received: true };
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@caelens/database';
import type { Request } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequiresRecentAuth } from '../common/decorators/recent-auth.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import {
  NewsletterMessageDto,
  NewsletterTokenDto,
  SubscribeDto,
  SubscriberQueryDto,
} from './dto/newsletter.dto';
import { NewsletterService } from './newsletter.service';

/** Sign-up, confirmation and unsubscribing. No account is needed for any. */
@ApiTags('newsletter')
@Controller('newsletter')
@Public()
export class NewsletterController {
  constructor(private readonly newsletter: NewsletterService) {}

  @Post('subscribe')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { ttl: 3_600_000, limit: 5 } })
  @ApiOperation({ summary: 'Ask for the newsletter; a confirmation link is emailed' })
  @ApiOkResponse({ type: NewsletterMessageDto })
  async subscribe(
    @Body() dto: SubscribeDto,
    @Req() request: Request,
  ): Promise<NewsletterMessageDto> {
    await this.newsletter.subscribe(dto.email, { ipAddress: request.ip ?? null });

    // The same words whoever is on the list, so this cannot be used to find out.
    return { message: 'Check your inbox for a link to confirm. Nothing is sent until you do.' };
  }

  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 3_600_000, limit: 30 } })
  @ApiOperation({ summary: 'Confirm a subscription with the emailed token' })
  @ApiOkResponse({ type: NewsletterMessageDto })
  async confirm(
    @Body() dto: NewsletterTokenDto,
    @Req() request: Request,
  ): Promise<NewsletterMessageDto> {
    await this.newsletter.confirm(dto.token, { ipAddress: request.ip ?? null });
    return { message: 'You are subscribed.' };
  }

  @Post('unsubscribe')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 3_600_000, limit: 30 } })
  @ApiOperation({ summary: 'Leave the list, with the token from any email' })
  @ApiOkResponse({ type: NewsletterMessageDto })
  async unsubscribe(
    @Body() dto: NewsletterTokenDto,
    @Req() request: Request,
  ): Promise<NewsletterMessageDto> {
    await this.newsletter.unsubscribe(dto.token, { ipAddress: request.ip ?? null });
    return { message: 'You are unsubscribed.' };
  }

  /**
   * What a mail program's own "unsubscribe" button posts to (RFC 8058). The
   * token is in the address; the body it sends says nothing we need.
   */
  @Post('one-click')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 3_600_000, limit: 300 } })
  @ApiOperation({ summary: 'One-click unsubscribe, for mail programs' })
  async oneClick(@Query('token') token: string, @Req() request: Request): Promise<void> {
    await this.newsletter.unsubscribe(String(token ?? ''), { ipAddress: request.ip ?? null });
  }
}

/** The mailing list, for staff. */
@ApiTags('admin/newsletter')
@Controller('admin/newsletter/subscribers')
@Roles(UserRole.ADMIN, UserRole.STAFF)
export class AdminNewsletterController {
  constructor(private readonly newsletter: NewsletterService) {}

  @Get()
  @ApiOperation({ summary: 'Subscribers, newest first, with the counts by status' })
  async list(@Query() query: SubscriberQueryDto) {
    return this.newsletter.list(query);
  }

  // Declared before `:id` so "export" is never read as one.
  @RequiresRecentAuth()
  @Get('export')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('content-disposition', 'attachment; filename="caelens-newsletter-subscribers.csv"')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Confirmed subscribers as CSV' })
  async export(@CurrentUser() user: AuthenticatedUser, @Req() request: Request): Promise<string> {
    return this.newsletter.exportConfirmed({ actorId: user.id, ipAddress: request.ip ?? null });
  }

  @RequiresRecentAuth()
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Erase a subscriber entirely' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<void> {
    await this.newsletter.remove(id, { actorId: user.id, ipAddress: request.ip ?? null });
  }
}

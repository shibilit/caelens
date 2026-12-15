import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Patch,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../common/guards/jwt-auth.guard';
import { readCookie } from '../common/http/cookies';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { MailService, redact } from '../mail/mail.service';
import {
  emailChangeConfirmMail,
  emailChangedMail,
  emailChangeRequestedMail,
  passwordChangedMail,
  passwordResetMail,
} from '../mail/templates';
import { AuthService, EMAIL_CHANGE_TTL_MS, RESET_TOKEN_TTL_MS } from './auth.service';
import { AuthSessionDto, AuthUserDto } from './dto/auth-response.dto';
import {
  ChangeEmailDto,
  ChangePasswordDto,
  ConfirmEmailDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  UpdateProfileDto,
} from './dto/auth.dto';
import { parseDuration, type IssuedTokens, type SessionContext } from './token.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { ttl: 3_600_000, limit: 10 } })
  @ApiOperation({ summary: 'Create a customer account and sign in' })
  @ApiOkResponse({ type: AuthSessionDto })
  async register(
    @Body() dto: RegisterDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionDto> {
    const result = await this.auth.register(dto, sessionContext(request));
    this.setAuthCookies(response, result.tokens);
    return { user: result.user, accessToken: result.tokens.accessToken };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  // Tight limit: this is the endpoint credential stuffing aims at.
  @Throttle({ default: { ttl: 900_000, limit: 10 } })
  @ApiOperation({ summary: 'Sign in' })
  @ApiOkResponse({ type: AuthSessionDto })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionDto> {
    const result = await this.auth.login(dto, sessionContext(request));
    this.setAuthCookies(response, result.tokens);
    return { user: result.user, accessToken: result.tokens.accessToken };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange the refresh cookie for a new session' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionDto> {
    const token = readCookie(request, REFRESH_COOKIE) ?? '';
    const result = await this.auth.refresh(token, sessionContext(request));
    this.setAuthCookies(response, result.tokens);
    return { user: result.user, accessToken: result.tokens.accessToken };
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out and revoke the refresh session' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(readCookie(request, REFRESH_COOKIE));
    this.clearAuthCookies(response);
  }

  @Get('me')
  @ApiOperation({ summary: 'The signed-in user' })
  @ApiOkResponse({ type: AuthUserDto })
  async me(@CurrentUser() user: AuthenticatedUser): Promise<AuthUserDto> {
    return this.auth.currentUser(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update your own name and phone' })
  @ApiOkResponse({ type: AuthUserDto })
  async updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
    @Req() request: Request,
  ): Promise<AuthUserDto> {
    return this.auth.updateProfile(user.id, dto, sessionContext(request));
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  // A stolen session must not become a way to guess the password.
  @Throttle({ default: { ttl: 900_000, limit: 10 } })
  @ApiOperation({ summary: 'Change your password; signs out every other device' })
  @ApiOkResponse({ type: AuthSessionDto })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionDto> {
    const result = await this.auth.changePassword(user.id, dto, sessionContext(request));
    this.setAuthCookies(response, result.tokens);

    // Tells the owner, in case it was not them.
    const siteUrl = this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');
    await this.mail.send({
      to: result.user.email,
      ...passwordChangedMail({ forgotUrl: `${siteUrl}/forgot-password` }),
    });

    return { user: result.user, accessToken: result.tokens.accessToken };
  }

  @Post('change-email')
  @HttpCode(HttpStatus.ACCEPTED)
  // Each call sends mail to an address of the caller's choosing.
  @Throttle({ default: { ttl: 3_600_000, limit: 5 } })
  @ApiOperation({ summary: 'Ask to change your email; a link is sent to the new address' })
  async changeEmail(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangeEmailDto,
    @Req() request: Request,
  ): Promise<{ message: string }> {
    const issued = await this.auth.requestEmailChange(user.id, dto, sessionContext(request));
    const siteUrl = this.siteUrl();

    const delivered = await this.mail.send({
      to: dto.newEmail,
      ...emailChangeConfirmMail({
        confirmUrl: `${siteUrl}/confirm-email?token=${encodeURIComponent(issued.token)}`,
        expiresInMinutes: Math.round(EMAIL_CHANGE_TTL_MS / 60_000),
      }),
    });
    if (!delivered) {
      throw new ServiceUnavailableException(
        'We could not send the confirmation email. Please try again shortly.',
      );
    }

    // The current address hears of it too, while it still can.
    await this.mail.send({
      to: issued.currentEmail,
      ...emailChangeRequestedMail({
        newEmail: redact(dto.newEmail),
        forgotUrl: `${siteUrl}/forgot-password`,
      }),
    });

    return {
      message: `Check ${dto.newEmail} for a link to confirm. Your email stays the same until you do.`,
    };
  }

  @Public()
  @Post('confirm-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 3_600_000, limit: 10 } })
  @ApiOperation({ summary: 'Complete an email change using the emailed token' })
  async confirmEmail(
    @Body() dto: ConfirmEmailDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ message: string }> {
    const changed = await this.auth.confirmEmailChange(dto.token, sessionContext(request));
    this.clearAuthCookies(response);

    await this.mail.send({
      to: changed.oldEmail,
      ...emailChangedMail({ newEmail: redact(changed.newEmail) }),
    });

    return { message: 'Your email has been changed. Please sign in with the new address.' };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { ttl: 3_600_000, limit: 5 } })
  @ApiOperation({ summary: 'Request a password reset link' })
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() request: Request): { message: string } {
    const context = sessionContext(request);
    const siteUrl = this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');

    // Done after the answer is given. Sending an email takes far longer than
    // finding there is no account, so waiting for it would let anyone tell
    // registered addresses from unknown ones by timing the response.
    void this.auth
      .requestPasswordReset(dto.email, context)
      .then(async (issued) => {
        if (!issued) return;

        // Emailed, never logged and never in the response. In development the
        // mail transport writes the message to the console instead; production
        // refuses to boot with that transport, because a reset link in a log is
        // a credential anyone who reads the log can use.
        await this.mail.send({
          to: dto.email,
          ...passwordResetMail({
            resetUrl: `${siteUrl}/reset-password?token=${encodeURIComponent(issued.token)}`,
            expiresInMinutes: Math.round(RESET_TOKEN_TTL_MS / 60_000),
          }),
        });
      })
      .catch((error: unknown) => {
        this.logger.error(
          `Password reset request failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      });

    // Identical response, in identical time, either way.
    return {
      message: 'If an account exists for that address, a reset link is on its way.',
    };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 3_600_000, limit: 10 } })
  @ApiOperation({ summary: 'Set a new password using a reset token' })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ message: string }> {
    await this.auth.resetPassword(dto.token, dto.password, sessionContext(request));
    this.clearAuthCookies(response);
    return { message: 'Your password has been changed. Please sign in.' };
  }

  private siteUrl(): string {
    return this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');
  }

  private setAuthCookies(response: Response, tokens: IssuedTokens): void {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    const domain = this.config.get<string>('COOKIE_DOMAIN') || undefined;

    const base = {
      httpOnly: true,
      // Lax, not Strict: the session must survive arriving from a payment
      // provider's redirect. Lax still blocks cross-site POSTs.
      sameSite: 'lax',
      secure: isProduction,
      domain,
      path: '/',
    } as const;

    response.cookie(ACCESS_COOKIE, tokens.accessToken, {
      ...base,
      maxAge: parseDuration(this.config.get<string>('JWT_ACCESS_TTL', '15m')),
    });

    response.cookie(REFRESH_COOKIE, tokens.refreshToken, {
      ...base,
      // Scoped to the one endpoint that consumes it, so it is not attached to
      // every request the browser makes.
      path: '/api/v1/auth',
      expires: tokens.refreshExpiresAt,
    });
  }

  private clearAuthCookies(response: Response): void {
    const domain = this.config.get<string>('COOKIE_DOMAIN') || undefined;
    response.clearCookie(ACCESS_COOKIE, { path: '/', domain });
    response.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth', domain });
  }
}

function sessionContext(request: Request): SessionContext {
  return {
    userAgent: request.headers['user-agent'] ?? null,
    ipAddress: request.ip ?? null,
  };
}

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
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
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_REFRESH_COOKIE,
  ADMIN_STEPUP_COOKIE,
  isAdminRequest,
} from '../common/http/admin-surface';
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
import { TurnstileService } from './turnstile.service';
import {
  AuthSessionDto,
  AuthUserDto,
  MfaChallengeResponseDto,
  MfaEnrolledResponseDto,
  MfaSetupResponseDto,
} from './dto/auth-response.dto';
import {
  ChangeEmailDto,
  ChangePasswordDto,
  ConfirmEmailDto,
  ForgotPasswordDto,
  LoginDto,
  MfaChallengeDto,
  MfaCodeDto,
  ReauthDto,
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
    private readonly turnstile: TurnstileService,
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
    await this.turnstile.assert(dto.captchaToken, request.ip);
    const result = await this.auth.register(dto, this.context(request));
    this.setAuthCookies(request, response, result.tokens);
    return { user: result.user, accessToken: result.tokens.accessToken };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  // Tight limit: this is the endpoint credential stuffing aims at.
  @Throttle({ default: { ttl: 900_000, limit: 10 } })
  @ApiOperation({ summary: 'Sign in' })
  @ApiOkResponse({
    description: 'A session, or (for staff) a second step still to complete.',
    type: AuthSessionDto,
  })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionDto | MfaChallengeResponseDto> {
    const outcome = await this.auth.login(dto, this.context(request));

    if (outcome.kind === 'mfa') {
      // No cookies yet: a password alone does not sign staff in.
      return { mfaRequired: true, mode: outcome.mode, mfaToken: outcome.mfaToken };
    }

    this.setAuthCookies(request, response, outcome.result.tokens);
    await this.markFresh(request, response, outcome.result.user);
    return { user: outcome.result.user, accessToken: outcome.result.tokens.accessToken };
  }

  @Public()
  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 900_000, limit: 15 } })
  @ApiOperation({ summary: 'Second step: the code from the authenticator app' })
  @ApiOkResponse({ type: AuthSessionDto })
  async mfaVerify(
    @Body() dto: MfaCodeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionDto> {
    const result = await this.auth.completeMfa(dto.mfaToken, dto.code, this.context(request));
    this.setAuthCookies(request, response, result.tokens);
    await this.markFresh(request, response, result.user);
    return { user: result.user, accessToken: result.tokens.accessToken };
  }

  @Public()
  @Post('mfa/setup')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 900_000, limit: 10 } })
  @ApiOperation({ summary: 'First time only: make the secret for the authenticator app' })
  @ApiOkResponse({ type: MfaSetupResponseDto })
  async mfaSetup(
    @Body() dto: MfaChallengeDto,
    @Req() request: Request,
  ): Promise<MfaSetupResponseDto> {
    return this.auth.beginMfaEnrolment(dto.mfaToken, this.context(request));
  }

  @Public()
  @Post('mfa/enable')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 900_000, limit: 15 } })
  @ApiOperation({ summary: 'First time only: prove the app works, and sign in' })
  @ApiOkResponse({ type: MfaEnrolledResponseDto })
  async mfaEnable(
    @Body() dto: MfaCodeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<MfaEnrolledResponseDto> {
    const result = await this.auth.finishMfaEnrolment(
      dto.mfaToken,
      dto.code,
      this.context(request),
    );
    this.setAuthCookies(request, response, result.tokens);
    await this.markFresh(request, response, result.user);
    return {
      user: result.user,
      accessToken: result.tokens.accessToken,
      recoveryCodes: result.recoveryCodes,
    };
  }

  @Post('reauth')
  @HttpCode(HttpStatus.OK)
  // Signed in, so this is not the place credential stuffing aims at; but each try
  // is a password guess, so it is limited as sign-in is.
  @Throttle({ default: { ttl: 900_000, limit: 15 } })
  @ApiOperation({ summary: 'Confirm your password (and code) before a sensitive action' })
  async reauth(
    @Body() dto: ReauthDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ confirmedForSeconds: number }> {
    const pass = await this.auth.reauthenticate(user.id, dto, this.context(request));
    this.setStepUpCookie(request, response, pass);
    return { confirmedForSeconds: pass.seconds };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange the refresh cookie for a new session' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthSessionDto> {
    const names = this.cookieNames(request);
    const token = readCookie(request, names.refresh) ?? '';
    const result = await this.auth.refresh(token, this.context(request));
    this.setAuthCookies(request, response, result.tokens);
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
    await this.auth.logout(readCookie(request, this.cookieNames(request).refresh));
    this.clearAuthCookies(request, response);
  }

  @Get('sessions')
  @ApiOperation({ summary: 'The devices this account is signed in on' })
  async sessions(@CurrentUser() user: AuthenticatedUser, @Req() request: Request) {
    // The refresh cookie is scoped to /api/v1/auth, which this route is under,
    // so the browser sends it: that is how "this device" is known.
    const current = readCookie(request, this.cookieNames(request).refresh);
    return this.auth.listSessions(user.id, current);
  }

  @Post('sessions/revoke-others')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign out everywhere except this device' })
  async revokeOthers(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<{ signedOut: number }> {
    const current = readCookie(request, this.cookieNames(request).refresh);
    return {
      signedOut: await this.auth.revokeOtherSessions(user.id, current, this.context(request)),
    };
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign one device out' })
  async revokeSession(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ): Promise<void> {
    await this.auth.revokeSession(user.id, id, this.context(request));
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
    return this.auth.updateProfile(user.id, dto, this.context(request));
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
    const result = await this.auth.changePassword(user.id, dto, this.context(request));
    this.setAuthCookies(request, response, result.tokens);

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
    const issued = await this.auth.requestEmailChange(user.id, dto, this.context(request));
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
    const changed = await this.auth.confirmEmailChange(dto.token, this.context(request));
    this.clearAuthCookies(request, response);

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
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() request: Request,
  ): Promise<{ message: string }> {
    // First, before anything about the address is looked at.
    await this.turnstile.assert(dto.captchaToken, request.ip);

    const context = this.context(request);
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
    await this.auth.resetPassword(dto.token, dto.password, this.context(request));
    this.clearAuthCookies(request, response);
    return { message: 'Your password has been changed. Please sign in.' };
  }

  private siteUrl(): string {
    return this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');
  }

  /** Whether this request arrived on the dashboard's own hostname. */
  private onAdminHost(request: Request): boolean {
    return isAdminRequest(request, this.config.get<string>('ADMIN_HOST') || undefined);
  }

  private context(request: Request): SessionContext {
    return { ...sessionContext(request), admin: this.onAdminHost(request) };
  }

  /** A staff member who has just signed in has just proved who they are: no second prompt yet. */
  private async markFresh(
    request: Request,
    response: Response,
    user: { id: string; role: string },
  ): Promise<void> {
    if (user.role === 'CUSTOMER') return;
    this.setStepUpCookie(request, response, await this.auth.freshPass(user.id));
  }

  /** Host-only and HttpOnly, like the session itself, and gone when the browser is closed. */
  private setStepUpCookie(
    request: Request,
    response: Response,
    pass: { token: string; seconds: number },
  ): void {
    response.cookie(ADMIN_STEPUP_COOKIE, pass.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get<string>('NODE_ENV') === 'production',
      path: '/',
      maxAge: pass.seconds * 1000,
    });
    void request;
  }

  private cookieNames(request: Request) {
    return this.onAdminHost(request)
      ? { access: ADMIN_ACCESS_COOKIE, refresh: ADMIN_REFRESH_COOKIE }
      : { access: ACCESS_COOKIE, refresh: REFRESH_COOKIE };
  }

  /**
   * The dashboard's cookies have their own names and belong to its hostname
   * alone: no Domain, so the shop's pages, and anything else under the parent
   * domain, never receive them. Customers' keep the shared domain so the shop
   * and its API can both read them.
   */
  private cookieDomain(request: Request): string | undefined {
    return this.onAdminHost(request)
      ? undefined
      : this.config.get<string>('COOKIE_DOMAIN') || undefined;
  }

  private setAuthCookies(request: Request, response: Response, tokens: IssuedTokens): void {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    const names = this.cookieNames(request);

    const base = {
      httpOnly: true,
      // Lax, not Strict: the session must survive arriving from a payment
      // provider's redirect, or from Cloudflare Access's sign-in for the
      // dashboard. Lax still blocks cross-site POSTs.
      sameSite: 'lax',
      secure: isProduction,
      domain: this.cookieDomain(request),
      path: '/',
    } as const;

    response.cookie(names.access, tokens.accessToken, {
      ...base,
      maxAge: parseDuration(this.config.get<string>('JWT_ACCESS_TTL', '15m')),
    });

    response.cookie(names.refresh, tokens.refreshToken, {
      ...base,
      // Scoped to the one endpoint that consumes it, so it is not attached to
      // every request the browser makes.
      path: '/api/v1/auth',
      expires: tokens.refreshExpiresAt,
    });
  }

  private clearAuthCookies(request: Request, response: Response): void {
    const names = this.cookieNames(request);
    const domain = this.cookieDomain(request);
    response.clearCookie(names.access, { path: '/', domain });
    response.clearCookie(names.refresh, { path: '/api/v1/auth', domain });
    response.clearCookie(ADMIN_STEPUP_COOKIE, { path: '/' });
  }
}

function sessionContext(request: Request): SessionContext {
  return {
    userAgent: request.headers['user-agent'] ?? null,
    ipAddress: request.ip ?? null,
  };
}

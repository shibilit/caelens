import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const DEFAULT_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Cloudflare Turnstile: the "are you a person" check on the forms bots like
 * (registration, password reset, and sign-in once it has started failing).
 *
 * The browser solves a challenge and sends the resulting token along with the
 * form. The token means nothing by itself: it is checked here, with Cloudflare,
 * using a secret that never reaches the browser. Each token works once.
 *
 * Off unless TURNSTILE_SECRET_KEY is set, so the shop runs without it.
 *
 * If Cloudflare cannot be reached, the check fails closed: nobody gets through
 * until it can. The alternative, letting everyone through, would turn the check
 * off for exactly as long as an attacker can keep Cloudflare unreachable.
 */
@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name);

  constructor(private readonly config: ConfigService) {}

  get enabled(): boolean {
    return Boolean(this.config.get<string>('TURNSTILE_SECRET_KEY'));
  }

  /** Does nothing when the check is off; otherwise throws unless the token is genuine. */
  async assert(token: string | undefined, ipAddress: string | null | undefined): Promise<void> {
    if (!this.enabled) return;

    if (!token) {
      throw new ForbiddenException({
        message: 'Please complete the check below.',
        error: 'CAPTCHA_REQUIRED',
      });
    }

    if (!(await this.verify(token, ipAddress))) {
      throw new ForbiddenException({
        message: 'That check did not pass. Please try again.',
        error: 'CAPTCHA_FAILED',
      });
    }
  }

  private async verify(token: string, ipAddress: string | null | undefined): Promise<boolean> {
    const body = new URLSearchParams({
      secret: this.config.getOrThrow<string>('TURNSTILE_SECRET_KEY'),
      response: token,
    });
    if (ipAddress) body.set('remoteip', ipAddress);

    try {
      const response = await fetch(
        this.config.get<string>('TURNSTILE_VERIFY_URL') || DEFAULT_VERIFY_URL,
        { method: 'POST', body, signal: AbortSignal.timeout(5_000) },
      );
      if (!response.ok) return false;

      const result = (await response.json()) as { success?: boolean };
      return result.success === true;
    } catch (error) {
      this.logger.warn(
        `Could not reach Turnstile; refusing the request: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}

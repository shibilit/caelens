import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface OutgoingMail {
  to: string;
  subject: string;
  /** Plain text. Always sent: some inboxes and every screen reader prefer it. */
  text: string;
  html: string;
  /**
   * Stable key for this message. A retry with the same key is delivered once,
   * so an order confirmation sent on a request that is then retried does not
   * reach the customer twice.
   */
  idempotencyKey?: string;
  /** Extra message headers, e.g. List-Unsubscribe on a newsletter. */
  headers?: Record<string, string>;
}

/** Where a customer's reply goes. The sending address has no inbox of its own. */
const REPLY_TO = 'support@caelens.com';

/**
 * Transactional email.
 *
 * Two transports and nothing cleverer:
 *
 *   **log**    — development. The message is written to the server log.
 *   **resend** — production. Resend's HTTP API, chosen for a free tier that
 *                covers a launch-sized shop and for needing nothing more than
 *                `fetch`.
 *
 * Sending is best-effort from the caller's point of view: an order is not
 * un-placed because the confirmation email failed. Failures are logged loudly
 * instead, because a customer who never receives a reset link cannot get back
 * into their account.
 *
 * The log transport is refused in production by the config check. That is not
 * a nicety — a password reset link in a log file is a credential anyone with
 * log access can use.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  get transport(): 'log' | 'resend' {
    return this.config.get<string>('EMAIL_PROVIDER') === 'resend' ? 'resend' : 'log';
  }

  /** True when messages actually leave the building. */
  get delivers(): boolean {
    return this.transport === 'resend' && Boolean(this.apiKey);
  }

  private get apiKey(): string | undefined {
    return this.config.get<string>('EMAIL_PROVIDER_API_KEY');
  }

  private get from(): string {
    return this.config.get<string>('EMAIL_FROM') ?? 'CAELENS <orders@caelens.com>';
  }

  /** Sends a message. Resolves false on failure rather than throwing. */
  async send(mail: OutgoingMail): Promise<boolean> {
    if (this.transport === 'log') {
      // Development only — production refuses to boot with this transport.
      this.logger.log(`[mail:log] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
      return true;
    }

    if (!this.apiKey) {
      this.logger.error(`Email not sent to ${redact(mail.to)}: EMAIL_PROVIDER_API_KEY is not set`);
      return false;
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          'content-type': 'application/json',
          ...(mail.idempotencyKey ? { 'idempotency-key': mail.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: this.from,
          to: [mail.to],
          reply_to: REPLY_TO,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          ...(mail.headers ? { headers: mail.headers } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        // The recipient is redacted in logs: an address is personal data, and
        // the log is read by more people than the customer table is.
        this.logger.error(
          `Email "${mail.subject}" to ${redact(mail.to)} failed: ${response.status} ${detail.slice(0, 200)}`,
        );
        return false;
      }

      return true;
    } catch (error) {
      this.logger.error(
        `Email "${mail.subject}" to ${redact(mail.to)} did not complete: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }
}

/** "arun@example.com" → "a***@example.com", for logs. */
export function redact(address: string): string {
  const [local = '', domain = ''] = address.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

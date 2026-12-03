import { Logger } from '@nestjs/common';

/** One alert per distinct failure per this many milliseconds. */
const QUIET_PERIOD_MS = 60_000;

/**
 * Tells a person when the API is failing.
 *
 * Posts a short message to a Slack or Discord incoming webhook on every 5xx —
 * the lean-budget version of error monitoring the PRD asks for: free, no SDK,
 * and enough to hear that checkout is broken before a customer has to say so.
 *
 * Deliberately quiet about detail: the message names the route, the status
 * and the request id, never the request body or the error's text, because a
 * chat channel is read by more people than the logs are and an exception
 * message can carry customer data. The id is what leads to the full story in
 * the logs.
 *
 * Rate-limited per failure so one broken route during a sale produces one
 * message a minute, not one per customer.
 */
export class Alerts {
  private readonly logger = new Logger(Alerts.name);
  private readonly lastSent = new Map<string, number>();

  constructor(
    private readonly webhookUrl: string | undefined,
    private readonly environment: string,
  ) {}

  get enabled(): boolean {
    return Boolean(this.webhookUrl);
  }

  /** Fire and forget: alerting must never slow down or fail a response. */
  serverError(input: { method: string; path: string; status: number; requestId?: string }): void {
    if (!this.webhookUrl) return;

    // Ids and numbers in a path would make every request its own "failure"
    // and defeat the rate limit, so they are folded together.
    const route = input.path
      .split('?')[0]!
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
      .replace(/\/CL-\d{4}-\d+/g, '/:orderNumber');
    const key = `${input.method} ${route} ${input.status}`;

    const now = Date.now();
    const previous = this.lastSent.get(key) ?? 0;
    if (now - previous < QUIET_PERIOD_MS) return;
    this.lastSent.set(key, now);

    const text =
      `:rotating_light: CAELENS ${this.environment}: ${input.method} ${route} answered ${input.status}` +
      (input.requestId ? ` (request ${input.requestId})` : '');

    // Both field names, so the same URL works for Slack (`text`) and Discord
    // (`content`) without anyone having to say which they use.
    void fetch(this.webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(5000),
    }).catch((error: unknown) => {
      this.logger.warn(
        `Could not send an alert: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }
}

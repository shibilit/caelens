import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { refundIdempotencyKey } from './signature';

const API = 'https://api.razorpay.com/v1';

/** How long to wait on the gateway before giving up on a request. */
const TIMEOUT_MS = 10_000;

export interface GatewayOrder {
  id: string;
  amount: number;
  currency: string;
  status: 'created' | 'attempted' | 'paid';
  receipt: string | null;
}

export interface GatewayRefund {
  id: string;
  amount: number;
  status: 'pending' | 'processed' | 'failed';
  payment_id: string;
}

export interface GatewayPayment {
  id: string;
  order_id: string | null;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  amount: number;
  currency: string;
  method: string | null;
  captured: boolean;
  error_description?: string | null;
  amount_refunded?: number;
  /** Unix seconds. Used to replay a gateway order's attempts oldest first. */
  created_at?: number;
}

/**
 * The Razorpay REST API, over `fetch`.
 *
 * Deliberately not the official SDK. Four endpoints are used — create an
 * order, read a payment, capture, refund — and each is a single authenticated
 * POST or GET. An SDK would add a dependency that has to be kept current for
 * the privilege of wrapping them, and would hide the request shapes the code
 * most needs to be explicit about.
 *
 * Every method answers with the gateway's own field names. Translating them
 * into house vocabulary here would mean inventing a mapping for states only
 * the gateway truly understands.
 */
@Injectable()
export class RazorpayClient {
  private readonly logger = new Logger(RazorpayClient.name);

  constructor(private readonly config: ConfigService) {}

  /** False when no keys are configured, so callers can say so plainly. */
  get isConfigured(): boolean {
    return Boolean(this.keyId && this.keySecret);
  }

  get publishableKeyId(): string | null {
    return this.keyId ?? null;
  }

  private get keyId(): string | undefined {
    return this.config.get<string>('RAZORPAY_KEY_ID');
  }

  private get keySecret(): string | undefined {
    return this.config.get<string>('RAZORPAY_KEY_SECRET');
  }

  /** The API key secret, for verifying a Checkout callback. */
  get checkoutSecret(): string | undefined {
    return this.keySecret;
  }

  /** The webhook secret, which is a different secret and must stay so. */
  get webhookSecret(): string | undefined {
    return this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');
  }

  /**
   * Creates a gateway order for one of ours.
   *
   * `receipt` is only a label that makes the order easy to find in the
   * Razorpay dashboard. It is not relied on to stop a second gateway order
   * being opened — the caller does that, by taking turns on our own order and
   * by the database allowing one open payment per order.
   */
  async createOrder(input: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<GatewayOrder> {
    return this.call<GatewayOrder>('POST', '/orders', {
      // Paise: Razorpay takes the smallest currency sub-unit, which is what
      // CAELENS stores anyway, so there is no conversion to get wrong.
      amount: input.amountPaise,
      currency: input.currency,
      receipt: input.receipt.slice(0, 40),
      notes: input.notes,
    });
  }

  async getPayment(paymentId: string): Promise<GatewayPayment> {
    return this.call<GatewayPayment>('GET', `/payments/${encodeURIComponent(paymentId)}`);
  }

  /**
   * Every attempt made against one gateway order, oldest first.
   *
   * This is how a payment is found when neither the browser's callback nor a
   * webhook told us about it: ask the gateway what happened to the order.
   */
  async getOrderPayments(gatewayOrderId: string): Promise<GatewayPayment[]> {
    const page = await this.call<{ items?: GatewayPayment[] }>(
      'GET',
      `/orders/${encodeURIComponent(gatewayOrderId)}/payments`,
    );

    return [...(page.items ?? [])].sort((a, b) => (a.created_at ?? 0) - (b.created_at ?? 0));
  }

  /**
   * Captures an authorised payment.
   *
   * Only needed when the account is not set to capture automatically. Calling
   * it on an already-captured payment is an error at the gateway, so the
   * caller checks first.
   */
  async capture(paymentId: string, amountPaise: number, currency: string): Promise<GatewayPayment> {
    return this.call<GatewayPayment>('POST', `/payments/${encodeURIComponent(paymentId)}/capture`, {
      amount: amountPaise,
      currency,
    });
  }

  /**
   * Refunds a captured payment, in whole or in part.
   *
   * The idempotency key is derived from our own refund row, so a retry after a
   * timeout joins the original request rather than issuing a second refund —
   * which is the failure that actually costs money here.
   */
  async refund(input: {
    paymentId: string;
    amountPaise: number;
    refundId: string;
    notes?: Record<string, string>;
  }): Promise<GatewayRefund> {
    return this.call<GatewayRefund>(
      'POST',
      `/payments/${encodeURIComponent(input.paymentId)}/refund`,
      { amount: input.amountPaise, speed: 'normal', notes: input.notes },
      { 'X-Refund-Idempotency': refundIdempotencyKey(input.refundId) },
    );
  }

  // -------------------------------------------------------------------------

  private async call<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    if (!this.isConfigured) {
      throw new ServiceUnavailableException('Online payment is not configured.');
    }

    const auth = Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64');

    let response: Response;

    try {
      response = await fetch(`${API}${path}`, {
        method,
        headers: {
          authorization: `Basic ${auth}`,
          accept: 'application/json',
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...headers,
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // A network failure is not a payment failure. Saying so plainly matters:
      // the money may well have moved, and the webhook will tell us.
      this.logger.error(
        `Razorpay ${method} ${path} did not complete: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      throw new ServiceUnavailableException('Could not reach the payment provider.');
    }

    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const described = (payload as { error?: { description?: string; code?: string } } | null)
        ?.error;

      // The gateway's description is written for a developer, not a shopper,
      // so it is logged rather than surfaced.
      this.logger.error(
        `Razorpay ${method} ${path} → ${response.status} ${described?.code ?? ''} ${
          described?.description ?? text.slice(0, 200)
        }`,
      );

      throw new ServiceUnavailableException('The payment provider rejected the request.');
    }

    return payload as T;
  }
}

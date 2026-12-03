import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The two signatures Razorpay asks us to check, and nothing else.
 *
 * Kept pure and dependency-free so they can be tested exhaustively without a
 * gateway account, a network, or a Nest container. These functions are the
 * only thing standing between "a request arrived" and "money moved", so they
 * are the most thoroughly tested code in the project.
 *
 * Two different secrets are involved and they must not be confused:
 *
 *   - the **API key secret** signs the Checkout callback
 *   - the **webhook secret** signs webhook bodies, and is set separately in
 *     the Razorpay dashboard
 *
 * Using one where the other belongs fails closed — every signature mismatches
 * — but the two are swapped easily enough that each function names which it
 * wants.
 */

/** HMAC-SHA256, hex, as Razorpay computes it. */
function sign(message: string | Buffer, secret: string): string {
  return createHmac('sha256', secret).update(message).digest('hex');
}

/**
 * Compares two hex digests without leaking where they first differ.
 *
 * `timingSafeEqual` throws on a length mismatch rather than returning false,
 * and a non-hex string would make the buffers a surprising length, so both
 * are handled before it is reached.
 */
function matches(expected: string, received: string): boolean {
  if (typeof received !== 'string' || expected.length !== received.length) return false;

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');

  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Verifies a webhook body against the `X-Razorpay-Signature` header.
 *
 * Takes the **raw bytes** of the request. Razorpay's documentation is explicit
 * that the body must not be parsed or re-serialised before signing: JSON
 * round-tripping reorders keys and changes whitespace, and the signature is
 * over the bytes that were sent, not over their meaning.
 */
export function verifyWebhookSignature(
  rawBody: Buffer | string,
  signature: string | undefined,
  webhookSecret: string,
): boolean {
  if (!signature || !webhookSecret) return false;

  return matches(sign(rawBody, webhookSecret), signature);
}

/**
 * Verifies the signature Checkout hands back to the browser.
 *
 * `orderId` must be the gateway order id **this server created and stored**,
 * never the `razorpay_order_id` the browser sent alongside the signature.
 * Razorpay's documentation calls this out specifically: taking the order id
 * from the same payload as the signature lets a caller supply a matched pair
 * of their own making, and the check becomes theatre.
 */
export function verifyCheckoutSignature(
  {
    orderId,
    paymentId,
  }: {
    /** The `order_xxx` read from our own payments table. */
    orderId: string;
    /** `razorpay_payment_id`, as returned by Checkout. */
    paymentId: string;
  },
  signature: string | undefined,
  keySecret: string,
): boolean {
  if (!signature || !keySecret || !orderId || !paymentId) return false;

  return matches(sign(`${orderId}|${paymentId}`, keySecret), signature);
}

/**
 * An idempotency key for a refund request.
 *
 * Razorpay requires at least ten characters of `[A-Za-z0-9_-]`, and requires
 * that a retry reuse the same key with the same body. Deriving it from the
 * refund row's own id means a retry of the same refund always produces the
 * same key, while a genuinely new refund never collides with it.
 */
export function refundIdempotencyKey(refundId: string): string {
  const cleaned = refundId.replace(/[^A-Za-z0-9_-]/g, '');
  return `caelens-refund-${cleaned}`.slice(0, 64);
}

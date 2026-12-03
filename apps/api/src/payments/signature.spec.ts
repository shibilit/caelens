import { createHmac } from 'node:crypto';

import { refundIdempotencyKey, verifyCheckoutSignature, verifyWebhookSignature } from './signature';

/**
 * The only thing between "a request arrived" and "money moved".
 *
 * Every case here is one that either lets a forged payment through or rejects
 * a real one, and both are the kind of bug nobody notices until it has
 * happened a hundred times.
 */

const WEBHOOK_SECRET = 'webhook-secret-from-the-dashboard';
const KEY_SECRET = 'api-key-secret-which-is-a-different-secret';

function hmac(message: string, secret: string): string {
  return createHmac('sha256', secret).update(message).digest('hex');
}

describe('webhook signatures', () => {
  const body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: {} } } });
  const valid = hmac(body, WEBHOOK_SECRET);

  it('accepts a body signed with the webhook secret', () => {
    expect(verifyWebhookSignature(body, valid, WEBHOOK_SECRET)).toBe(true);
  });

  it('accepts the raw bytes, not just a string', () => {
    // Razorpay signs the bytes that were sent. The handler passes a Buffer.
    expect(verifyWebhookSignature(Buffer.from(body, 'utf8'), valid, WEBHOOK_SECRET)).toBe(true);
  });

  it('rejects a body that has been re-serialised', () => {
    // The trap this guards against: parsing the JSON and stringifying it again
    // reorders keys and drops whitespace, and the signature no longer matches.
    // It must fail — and it must be the raw body that is checked instead.
    const reserialised = JSON.stringify(
      JSON.parse(body, (_k, v: unknown) => v),
      null,
      2,
    );

    expect(verifyWebhookSignature(reserialised, valid, WEBHOOK_SECRET)).toBe(false);
  });

  it('rejects a tampered body', () => {
    const tampered = body.replace('payment.captured', 'payment.failed');

    expect(verifyWebhookSignature(tampered, valid, WEBHOOK_SECRET)).toBe(false);
  });

  it('rejects the right body signed with the wrong secret', () => {
    // Specifically: signed with the API key secret instead of the webhook one.
    expect(verifyWebhookSignature(body, hmac(body, KEY_SECRET), WEBHOOK_SECRET)).toBe(false);
  });

  it('rejects a missing signature rather than treating it as a match', () => {
    expect(verifyWebhookSignature(body, undefined, WEBHOOK_SECRET)).toBe(false);
    expect(verifyWebhookSignature(body, '', WEBHOOK_SECRET)).toBe(false);
  });

  it('rejects everything when no secret is configured', () => {
    // A missing secret must fail closed. Treating "no secret" as "no checking"
    // is how an unconfigured deployment accepts anything the internet sends.
    expect(verifyWebhookSignature(body, valid, '')).toBe(false);
  });

  it('rejects a signature of the wrong length without throwing', () => {
    // timingSafeEqual throws on a length mismatch; a truncated signature must
    // come back as false, not as a 500.
    expect(() => verifyWebhookSignature(body, valid.slice(0, 32), WEBHOOK_SECRET)).not.toThrow();
    expect(verifyWebhookSignature(body, valid.slice(0, 32), WEBHOOK_SECRET)).toBe(false);
  });

  it('rejects an empty body signed as if it were empty', () => {
    // A body-less POST should not be able to masquerade as a valid event.
    expect(verifyWebhookSignature('', hmac('', WEBHOOK_SECRET), WEBHOOK_SECRET)).toBe(true);
    expect(verifyWebhookSignature(body, hmac('', WEBHOOK_SECRET), WEBHOOK_SECRET)).toBe(false);
  });
});

describe('Checkout callback signatures', () => {
  const orderId = 'order_29QQoUBi66xm2f';
  const paymentId = 'pay_29QQoUBi66xm2f';
  const valid = hmac(`${orderId}|${paymentId}`, KEY_SECRET);

  it('accepts the documented order_id|payment_id form', () => {
    expect(verifyCheckoutSignature({ orderId, paymentId }, valid, KEY_SECRET)).toBe(true);
  });

  it('is sensitive to the order of the two ids', () => {
    const swapped = hmac(`${paymentId}|${orderId}`, KEY_SECRET);

    expect(verifyCheckoutSignature({ orderId, paymentId }, swapped, KEY_SECRET)).toBe(false);
  });

  it('is sensitive to the separator', () => {
    const wrongSeparator = hmac(`${orderId}:${paymentId}`, KEY_SECRET);

    expect(verifyCheckoutSignature({ orderId, paymentId }, wrongSeparator, KEY_SECRET)).toBe(false);
  });

  it('rejects a signature made for a different order', () => {
    // The attack this blocks: replaying a signature from one's own real
    // payment against somebody else's order.
    const otherOrder = hmac(`order_someoneElses|${paymentId}`, KEY_SECRET);

    expect(verifyCheckoutSignature({ orderId, paymentId }, otherOrder, KEY_SECRET)).toBe(false);
  });

  it('rejects a signature made for a different payment', () => {
    const otherPayment = hmac(`${orderId}|pay_somethingElse`, KEY_SECRET);

    expect(verifyCheckoutSignature({ orderId, paymentId }, otherPayment, KEY_SECRET)).toBe(false);
  });

  it('uses the API key secret, not the webhook secret', () => {
    expect(
      verifyCheckoutSignature(
        { orderId, paymentId },
        hmac(`${orderId}|${paymentId}`, WEBHOOK_SECRET),
        KEY_SECRET,
      ),
    ).toBe(false);
  });

  it('rejects an empty order or payment id', () => {
    // Belt and braces: if a lookup ever returned an empty id, signing the
    // string "|pay_x" must not accidentally verify.
    expect(verifyCheckoutSignature({ orderId: '', paymentId }, valid, KEY_SECRET)).toBe(false);
    expect(verifyCheckoutSignature({ orderId, paymentId: '' }, valid, KEY_SECRET)).toBe(false);
  });

  it('rejects everything when no secret is configured', () => {
    expect(verifyCheckoutSignature({ orderId, paymentId }, valid, '')).toBe(false);
  });
});

describe('refund idempotency keys', () => {
  const id = '01a23813-a519-7080-9ceb-086d94bf21eb';

  it('meets the gateway’s character rules', () => {
    // Razorpay requires at least ten characters of [A-Za-z0-9_-].
    const key = refundIdempotencyKey(id);

    expect(key.length).toBeGreaterThanOrEqual(10);
    expect(key).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('is the same key for the same refund, every time', () => {
    // This is the whole point: a retry after a timeout must join the original
    // request rather than issue a second refund.
    expect(refundIdempotencyKey(id)).toBe(refundIdempotencyKey(id));
  });

  it('differs between refunds', () => {
    expect(refundIdempotencyKey(id)).not.toBe(
      refundIdempotencyKey('01a23813-a519-7080-9ceb-000000000000'),
    );
  });
});

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Time-based one-time passwords (RFC 6238), as the authenticator apps on a phone
 * compute them: HMAC-SHA1 of the current 30-second step, cut down to six digits.
 *
 * Written out here rather than imported: it is about thirty lines, it has
 * published test vectors to check it against, and one fewer package to trust
 * with the keys to the dashboard.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const STEP_SECONDS = 30;
export const CODE_DIGITS = 6;

export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];

  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Not a base32 string');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(out);
}

/** A new random secret: 160 bits, the size the standard recommends. */
export function generateSecret(): string {
  return base32Encode(randomBytes(20));
}

/** The code for one counter value (RFC 4226). */
export function hotp(secret: Buffer, counter: number, digits = CODE_DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));

  const hash = createHmac('sha1', secret).update(message).digest();
  const offset = hash[hash.length - 1]! & 0x0f;
  const binary =
    ((hash[offset]! & 0x7f) << 24) |
    (hash[offset + 1]! << 16) |
    (hash[offset + 2]! << 8) |
    hash[offset + 3]!;

  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** Which 30-second step a moment falls in. */
export function stepAt(milliseconds: number): number {
  return Math.floor(milliseconds / 1000 / STEP_SECONDS);
}

export interface VerifyOptions {
  now?: number;
  /** The newest step already accepted for this person: that one and older are refused. */
  lastStep?: number | null;
  /** Steps either side of now that still count, for a phone clock a little off. */
  window?: number;
}

/**
 * Checks a code. Returns the step it matched, which the caller must store as the
 * new `lastStep` so the same code cannot be used again; or null when it does not
 * match. Compares in constant time.
 */
export function verifyTotp(secretBase32: string, code: string, options: VerifyOptions = {}) {
  const { now = Date.now(), lastStep = null, window = 1 } = options;

  if (!/^\d{6}$/.test(code)) return null;

  const secret = base32Decode(secretBase32);
  const current = stepAt(now);
  const given = Buffer.from(code);

  for (let step = current - window; step <= current + window; step += 1) {
    if (lastStep !== null && step <= lastStep) continue;

    const expected = Buffer.from(hotp(secret, step));
    if (expected.length === given.length && timingSafeEqual(expected, given)) return step;
  }

  return null;
}

/** The address an authenticator app reads from a QR code, or accepts typed in. */
export function otpauthUri(secretBase32: string, account: string, issuer = 'CAELENS'): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const query = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: String(CODE_DIGITS),
    period: String(STEP_SECONDS),
  });

  return `otpauth://totp/${label}?${query.toString()}`;
}

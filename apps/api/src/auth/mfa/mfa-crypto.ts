import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Encrypts the authenticator secret before it is stored.
 *
 * Without this, a copy of the database would let someone generate every
 * administrator's codes. AES-256-GCM both hides the secret and detects any
 * change to it. The key lives in the server's environment, never in the
 * database, so the two have to be stolen separately.
 *
 * Stored form: `v1.<iv>.<tag>.<ciphertext>`, each part base64url.
 */

const VERSION = 'v1';

function keyFrom(base64: string): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== 32) throw new Error('MFA_ENCRYPTION_KEY must decode to exactly 32 bytes');
  return key;
}

export function encryptSecret(plain: string, keyBase64: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(keyBase64), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);

  return [VERSION, iv, cipher.getAuthTag(), body]
    .map((part, i) => (i === 0 ? String(part) : (part as Buffer).toString('base64url')))
    .join('.');
}

export function decryptSecret(stored: string, keyBase64: string): string {
  const [version, iv, tag, body] = stored.split('.');
  if (version !== VERSION || !iv || !tag || !body) throw new Error('Unreadable MFA secret');

  const decipher = createDecipheriv(
    'aes-256-gcm',
    keyFrom(keyBase64),
    Buffer.from(iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));

  return Buffer.concat([
    decipher.update(Buffer.from(body, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

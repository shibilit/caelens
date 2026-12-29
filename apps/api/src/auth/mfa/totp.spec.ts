import { randomBytes } from 'node:crypto';

import { decryptSecret, encryptSecret } from './mfa-crypto';
import {
  base32Decode,
  base32Encode,
  generateSecret,
  hotp,
  otpauthUri,
  stepAt,
  verifyTotp,
} from './totp';

/** Authenticator codes are the last barrier to the dashboard, so they are checked
 * against the published test vectors, not just against themselves. */

describe('base32', () => {
  it('matches the RFC 4648 examples', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
  });

  it('round-trips random secrets, ignoring spaces and case', () => {
    const secret = generateSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret.toLowerCase().replace(/(.{4})/g, '$1 ')))).toBe(secret);
  });
});

describe('totp (RFC 6238 test vectors, SHA-1, last six digits)', () => {
  const secret = Buffer.from('12345678901234567890');

  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('at %i seconds the code is %s', (seconds, code) => {
    expect(hotp(secret, stepAt(seconds * 1000))).toBe(code);
  });
});

describe('verifyTotp', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  const now = 1234567890 * 1000;
  const step = stepAt(now);

  it('accepts the current code and returns its step', () => {
    expect(verifyTotp(secret, '005924', { now })).toBe(step);
  });

  it('allows one step of clock drift either way, but no more', () => {
    const before = hotp(Buffer.from('12345678901234567890'), step - 1);
    const twoBefore = hotp(Buffer.from('12345678901234567890'), step - 2);
    expect(verifyTotp(secret, before, { now })).toBe(step - 1);
    expect(verifyTotp(secret, twoBefore, { now })).toBeNull();
  });

  it('refuses a code that was already used, and any older one', () => {
    expect(verifyTotp(secret, '005924', { now, lastStep: step })).toBeNull();
    expect(verifyTotp(secret, '005924', { now, lastStep: step - 1 })).toBe(step);
  });

  it.each(['', '12345', '1234567', 'abcdef', '00592 ', "' OR 1=1"])(
    'refuses a malformed code: %j',
    (code) => {
      expect(verifyTotp(secret, code, { now })).toBeNull();
    },
  );

  it('refuses a wrong code', () => {
    expect(verifyTotp(secret, '000000', { now })).toBeNull();
  });
});

describe('otpauthUri', () => {
  it('builds the address an authenticator app reads', () => {
    const uri = otpauthUri('ABCDEFGH', 'admin@example.com');
    expect(uri.startsWith('otpauth://totp/CAELENS:admin%40example.com?')).toBe(true);
    expect(uri).toContain('secret=ABCDEFGH');
    expect(uri).toContain('issuer=CAELENS');
  });
});

describe('secret encryption', () => {
  const key = randomBytes(32).toString('base64');

  it('round-trips, and never stores the secret in the clear', () => {
    const stored = encryptSecret('JBSWY3DPEHPK3PXP', key);
    expect(stored).not.toContain('JBSWY3DP');
    expect(decryptSecret(stored, key)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('gives a different result each time', () => {
    expect(encryptSecret('x', key)).not.toBe(encryptSecret('x', key));
  });

  it('refuses a different key', () => {
    const stored = encryptSecret('JBSWY3DPEHPK3PXP', key);
    expect(() => decryptSecret(stored, randomBytes(32).toString('base64'))).toThrow();
  });

  it('refuses a stored value that was altered', () => {
    const stored = encryptSecret('JBSWY3DPEHPK3PXP', key);
    const parts = stored.split('.');
    parts[3] = Buffer.from('tampered').toString('base64url');
    expect(() => decryptSecret(parts.join('.'), key)).toThrow();
  });

  it('rejects a key of the wrong length', () => {
    expect(() => encryptSecret('x', Buffer.alloc(16).toString('base64'))).toThrow(/32 bytes/);
  });
});

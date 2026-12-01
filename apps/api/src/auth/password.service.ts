import { Injectable } from '@nestjs/common';
import { ARGON2_PARAMS } from '@caelens/shared';
import { Algorithm, hash, verify } from '@node-rs/argon2';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** Shared with the database seed via @caelens/shared, so hashes interoperate. */
const ARGON2_OPTIONS = { algorithm: Algorithm.Argon2id, ...ARGON2_PARAMS } as const;

/**
 * A pre-computed hash of a throwaway value, used to spend the same CPU time on
 * a login for an address that does not exist as on one that does. Without it,
 * response timing tells an attacker which email addresses are registered.
 */
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2FsdA$8vF0kqZc1tS0eFUvPBpWlqBVNVZ5T0z0wQ6oQX0yJ2Y';

@Injectable()
export class PasswordService {
  /** Hashes a plaintext password with Argon2id. */
  async hash(plaintext: string): Promise<string> {
    return hash(plaintext, ARGON2_OPTIONS);
  }

  /** Verifies a password. Returns false rather than throwing on a bad hash. */
  async verify(storedHash: string, plaintext: string): Promise<boolean> {
    try {
      return await verify(storedHash, plaintext, ARGON2_OPTIONS);
    } catch {
      return false;
    }
  }

  /** Burns comparable CPU time when the account does not exist. */
  async wasteTime(plaintext: string): Promise<void> {
    await this.verify(DUMMY_HASH, plaintext);
  }

  /**
   * Generates a URL-safe token and its storage hash.
   *
   * Only the hash is persisted, so a database leak yields nothing that can be
   * presented back to the API. SHA-256 is right here, not Argon2: the token is
   * 256 bits of entropy, so there is nothing to brute-force.
   */
  createOpaqueToken(): { token: string; tokenHash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, tokenHash: this.hashToken(token) };
  }

  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /** Constant-time comparison of two hex digests. */
  matchesToken(token: string, expectedHash: string): boolean {
    const actual = Buffer.from(this.hashToken(token), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}

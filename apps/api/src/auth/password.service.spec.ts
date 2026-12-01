import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  describe('password hashing', () => {
    it('produces an argon2id hash that verifies', async () => {
      const hash = await service.hash('a-long-enough-passphrase');

      expect(hash.startsWith('$argon2id$')).toBe(true);
      await expect(service.verify(hash, 'a-long-enough-passphrase')).resolves.toBe(true);
    });

    it('rejects the wrong password', async () => {
      const hash = await service.hash('a-long-enough-passphrase');

      await expect(service.verify(hash, 'a-long-enough-passphrasE')).resolves.toBe(false);
    });

    it('salts: the same password hashes differently every time', async () => {
      const [first, second] = await Promise.all([
        service.hash('a-long-enough-passphrase'),
        service.hash('a-long-enough-passphrase'),
      ]);

      expect(first).not.toEqual(second);
    });

    it('returns false rather than throwing on a corrupt hash', async () => {
      await expect(service.verify('not-a-hash', 'anything')).resolves.toBe(false);
    });

    it('wasteTime resolves, so a missing account costs similar work', async () => {
      await expect(service.wasteTime('anything')).resolves.toBeUndefined();
    });
  });

  describe('opaque tokens', () => {
    it('returns a token with its storage hash, never the token itself', () => {
      const { token, tokenHash } = service.createOpaqueToken();

      expect(token.length).toBeGreaterThanOrEqual(42);
      expect(tokenHash).toHaveLength(64);
      expect(tokenHash).not.toContain(token);
      expect(service.hashToken(token)).toBe(tokenHash);
    });

    it('matches a token against its hash', () => {
      const { token, tokenHash } = service.createOpaqueToken();

      expect(service.matchesToken(token, tokenHash)).toBe(true);
    });

    it('rejects a different token', () => {
      const { tokenHash } = service.createOpaqueToken();
      const other = service.createOpaqueToken();

      expect(service.matchesToken(other.token, tokenHash)).toBe(false);
    });

    it('rejects a hash of the wrong length instead of throwing', () => {
      const { token } = service.createOpaqueToken();

      expect(service.matchesToken(token, 'abcd')).toBe(false);
    });

    it('generates a distinct token every time', () => {
      const tokens = new Set(Array.from({ length: 50 }, () => service.createOpaqueToken().token));

      expect(tokens.size).toBe(50);
    });
  });
});

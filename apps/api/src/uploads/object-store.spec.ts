import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LocalDiskStore, keyFromUrl } from './object-store';

describe('object store', () => {
  describe('keyFromUrl', () => {
    const base = 'https://media.caelens.com';

    it('reads the key out of a URL this store produced', () => {
      expect(keyFromUrl(`${base}/mx4abc-0123456789abcdef.webp`, base)).toBe(
        'mx4abc-0123456789abcdef.webp',
      );
    });

    it('tolerates a trailing slash on the configured base', () => {
      expect(keyFromUrl(`${base}/a.webp`, `${base}/`)).toBe('a.webp');
    });

    it('refuses a URL on another host', () => {
      // An image row pointing elsewhere must never become a delete request.
      expect(keyFromUrl('https://evil.example/a.webp', base)).toBeNull();
    });

    it('refuses a seeded site asset', () => {
      expect(keyFromUrl('/images/hero/backdrop-boutique.webp', base)).toBeNull();
    });

    it('refuses anything with a path separator in the key', () => {
      expect(keyFromUrl(`${base}/../secrets.env`, base)).toBeNull();
      expect(keyFromUrl(`${base}/nested/a.webp`, base)).toBeNull();
    });

    it('refuses a base that is only a prefix of the host', () => {
      // media.caelens.com.evil.example starts with the base string but is not it.
      expect(keyFromUrl(`${base}.evil.example/a.webp`, base)).toBeNull();
    });
  });

  describe('LocalDiskStore', () => {
    let directory: string;

    beforeEach(async () => {
      directory = await mkdtemp(join(tmpdir(), 'caelens-store-'));
    });

    afterEach(async () => {
      await rm(directory, { recursive: true, force: true });
    });

    it('writes the bytes and answers the public URL', async () => {
      const store = new LocalDiskStore(directory, 'http://localhost:3001/uploads');

      const url = await store.put('a1.webp', Buffer.from('hello'));

      expect(url).toBe('http://localhost:3001/uploads/a1.webp');
      expect(await readFile(join(directory, 'a1.webp'), 'utf8')).toBe('hello');
    });

    it('deletes what it wrote', async () => {
      const store = new LocalDiskStore(directory, 'http://localhost:3001/uploads');
      const url = await store.put('a2.webp', Buffer.from('x'));

      await store.remove(url);

      await expect(stat(join(directory, 'a2.webp'))).rejects.toThrow();
    });

    it('refuses to write an unsafe key', async () => {
      const store = new LocalDiskStore(directory, 'http://localhost:3001/uploads');

      await expect(store.put('../escape.txt', Buffer.from('x'))).rejects.toThrow(/unsafe/i);
    });

    it('does not throw when asked to remove something it never stored', async () => {
      const store = new LocalDiskStore(directory, 'http://localhost:3001/uploads');

      await expect(store.remove('http://localhost:3001/uploads/missing.webp')).resolves.toBe(
        undefined,
      );
    });
  });
});

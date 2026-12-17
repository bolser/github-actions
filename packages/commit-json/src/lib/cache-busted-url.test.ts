import { cacheBustedUrl } from './cache-busted-url.js';

describe('when called', () => {
  describe('and the url has no query', () => {
    it('adds ?t=', () => {
      expect(
        cacheBustedUrl({ url: 'https://x.test/commit.json', nonce: '42' }),
      ).toBe('https://x.test/commit.json?t=42');
    });
  });

  describe('and the url already has a query', () => {
    it('adds &t=', () => {
      expect(
        cacheBustedUrl({ url: 'https://x.test/commit.json?a=1', nonce: '42' }),
      ).toBe('https://x.test/commit.json?a=1&t=42');
    });
  });
});

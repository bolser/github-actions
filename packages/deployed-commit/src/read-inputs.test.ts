import { readInputs } from './read-inputs.js';

const URL = 'https://x.test/commit.json';

const inputs = (values: Record<string, string>) => ({
  get: (name: string) => values[name] ?? '',
});

describe('when called', () => {
  it('returns the url', () => {
    expect(readInputs(inputs({ url: ` ${URL} ` })).url).toBe(URL);
  });

  describe('and url is empty', () => {
    it('throws', () => {
      expect(() => readInputs(inputs({}))).toThrow('url is required.');
    });
  });

  describe('and url is not http(s)', () => {
    it('throws', () => {
      expect(() => readInputs(inputs({ url: 'file:///etc/passwd' }))).toThrow(
        'url must be an http(s) URL.',
      );
    });
  });

  describe('and checkout is empty', () => {
    it('checks out', () => {
      expect(readInputs(inputs({ url: URL })).checkout).toBe(true);
    });
  });

  describe('and checkout is "false"', () => {
    it('does not check out', () => {
      expect(readInputs(inputs({ url: URL, checkout: 'false' })).checkout).toBe(
        false,
      );
    });
  });
});

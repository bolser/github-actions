import { readInputs } from './read-inputs.js';

const URL = 'https://x.test/commit.json';
const SHA = 'abc1234'.padEnd(40, '0');

const inputs = (values: Record<string, string>) => ({
  get: (name: string) => values[name] ?? '',
});

const valid = { url: URL, 'expected-commit': SHA };

describe('when called', () => {
  it('returns the url and expected commit', () => {
    expect(readInputs(inputs(valid))).toMatchObject({
      url: URL,
      expectedCommit: SHA,
    });
  });

  describe('and the timings are not set', () => {
    it('waits up to 300s, polling every 10s', () => {
      expect(readInputs(inputs(valid))).toMatchObject({
        timeoutMs: 300_000,
        intervalMs: 10_000,
      });
    });
  });

  describe('and the timings are set', () => {
    it('returns them in milliseconds', () => {
      expect(
        readInputs(
          inputs({
            ...valid,
            'timeout-seconds': '30',
            'interval-seconds': '5',
          }),
        ),
      ).toMatchObject({ timeoutMs: 30_000, intervalMs: 5_000 });
    });
  });

  describe('and a timing is not a positive whole number', () => {
    it.each([
      ['timeout-seconds', '0'],
      ['timeout-seconds', 'soon'],
      ['interval-seconds', '-5'],
      ['interval-seconds', '2.5'],
    ])('throws for %s %s', (name, value) => {
      expect(() => readInputs(inputs({ ...valid, [name]: value }))).toThrow(
        `${name} must be a positive whole number.`,
      );
    });
  });

  describe('and previous-built-at is set', () => {
    it('returns it', () => {
      expect(
        readInputs(
          inputs({ ...valid, 'previous-built-at': '2026-12-17T09:30:00.000Z' }),
        ).previousBuiltAt,
      ).toBe('2026-12-17T09:30:00.000Z');
    });
  });

  describe('and previous-built-at is empty', () => {
    it('leaves it undefined', () => {
      expect(readInputs(inputs(valid)).previousBuiltAt).toBeUndefined();
    });
  });

  describe('and expected-commit is empty', () => {
    it('falls back to the workflow commit', () => {
      expect(
        readInputs(inputs({ url: URL, 'github-sha': SHA })).expectedCommit,
      ).toBe(SHA);
    });

    describe('and there is no workflow commit', () => {
      it('throws', () => {
        expect(() => readInputs(inputs({ url: URL }))).toThrow(
          'expected-commit is required.',
        );
      });
    });
  });

  describe('and expected-commit is not a full SHA', () => {
    it.each(['main', 'abc1234'])('throws for %s', (value) => {
      expect(() =>
        readInputs(inputs({ url: URL, 'expected-commit': value })),
      ).toThrow('expected-commit must be a full 40-character SHA.');
    });
  });

  describe('and url is empty', () => {
    it('throws', () => {
      expect(() => readInputs(inputs({ 'expected-commit': SHA }))).toThrow(
        'url is required.',
      );
    });
  });

  describe('and url is not http(s)', () => {
    it('throws', () => {
      expect(() =>
        readInputs(inputs({ ...valid, url: 'ftp://x.test/commit.json' })),
      ).toThrow('url must be an http(s) URL.');
    });
  });
});

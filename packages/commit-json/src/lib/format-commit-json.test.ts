import { formatCommitJson } from './format-commit-json.js';

const SHA = 'a'.repeat(40);

describe('when called', () => {
  describe('and the commit is a full SHA', () => {
    it('writes compact JSON with a trailing newline', () => {
      expect(
        formatCommitJson({ commit: SHA, builtAt: '2026-12-17T09:30:00.000Z' }),
      ).toBe(`{"commit":"${SHA}","builtAt":"2026-12-17T09:30:00.000Z"}\n`);
    });
  });

  describe('and the commit is short', () => {
    it('throws', () => {
      expect(() =>
        formatCommitJson({ commit: 'abc1234', builtAt: 'x' }),
      ).toThrow('commit must be a 40-character SHA, got "abc1234".');
    });
  });
});

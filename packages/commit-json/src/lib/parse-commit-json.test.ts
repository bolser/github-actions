import { parseCommitJson } from './parse-commit-json.js';

describe('when called', () => {
  describe('and the body has a commit and builtAt', () => {
    it('returns both', () => {
      expect(
        parseCommitJson({
          body: '{"commit":"abc1234","builtAt":"2026-12-17T09:30:00.000Z"}',
        }),
      ).toEqual({
        ok: true,
        commit: 'abc1234',
        builtAt: '2026-12-17T09:30:00.000Z',
      });
    });
  });

  describe('and builtAt is missing or not a date', () => {
    it.each(['{"commit":"abc1234"}', '{"commit":"abc1234","builtAt":"soon"}'])(
      'returns builtAt undefined for %s',
      (body) => {
        expect(parseCommitJson({ body })).toEqual({
          ok: true,
          commit: 'abc1234',
          builtAt: undefined,
        });
      },
    );
  });

  describe('and the body is an HTML page', () => {
    it('reports it is not JSON', () => {
      expect(parseCommitJson({ body: '<!doctype html><html></html>' })).toEqual(
        { ok: false, reason: 'is not JSON' },
      );
    });
  });

  describe('and the commit is upper case, padded, missing or not a string', () => {
    it.each([
      '{"commit":"ABC1234"}',
      '{"commit":" abc1234"}',
      '{}',
      '{"commit":123}',
      'null',
    ])('reports no valid commit for %s', (body) => {
      expect(parseCommitJson({ body })).toEqual({
        ok: false,
        reason: 'has no valid commit',
      });
    });
  });
});

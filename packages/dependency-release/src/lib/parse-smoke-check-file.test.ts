import { parseSmokeCheckFile } from './parse-smoke-check-file.js';

const valid = {
  staging: [{ url: 'https://staging.example.org/', text: 'Welcome' }],
  production: [{ url: 'https://example.org/', text: 'Welcome' }],
};

describe('when called', () => {
  describe('and the file has staging and production URLs', () => {
    it('returns them', () => {
      expect(parseSmokeCheckFile({ json: JSON.stringify(valid) })).toEqual(
        valid,
      );
    });
  });

  describe('and the production list is empty', () => {
    it('throws', () => {
      expect(() =>
        parseSmokeCheckFile({
          json: JSON.stringify({ ...valid, production: [] }),
        }),
      ).toThrow(
        'Smoke-check file needs at least one staging and one production URL.',
      );
    });
  });

  describe('and the staging list is missing', () => {
    it('throws', () => {
      expect(() =>
        parseSmokeCheckFile({
          json: JSON.stringify({ production: valid.production }),
        }),
      ).toThrow(
        'Smoke-check file needs at least one staging and one production URL.',
      );
    });
  });

  describe('and a target has no expected text', () => {
    it('throws', () => {
      expect(() =>
        parseSmokeCheckFile({
          json: JSON.stringify({
            ...valid,
            staging: [{ url: 'https://staging.example.org/' }],
          }),
        }),
      ).toThrow('Every smoke-check target needs a url and a text.');
    });
  });

  describe('and the file is not JSON', () => {
    it('throws', () => {
      expect(() => parseSmokeCheckFile({ json: '{ staging' })).toThrow();
    });
  });
});

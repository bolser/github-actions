import { checkStagingFree } from './check-staging-free.js';

describe('when called', () => {
  describe('and staging and prod point at the same commit', () => {
    it('passes', () => {
      expect(
        checkStagingFree({ stagingSha: 'aaaaaaa111', prodSha: 'aaaaaaa111' }),
      ).toEqual({ pass: true });
    });
  });

  describe('and staging is ahead of prod', () => {
    it('fails naming both commits', () => {
      expect(
        checkStagingFree({ stagingSha: 'bbbbbbb222', prodSha: 'aaaaaaa111' }),
      ).toEqual({
        pass: false,
        reason: 'Staging is in use: staging is at bbbbbbb and prod at aaaaaaa.',
      });
    });
  });
});

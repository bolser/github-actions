import { checkDependencyOnlyRange } from './check-dependency-only-range.js';
import type { RangeCommit } from './types.js';

const deps = (sha: string): RangeCommit => ({
  sha,
  authorLogin: 'dependabot[bot]',
  message: 'DEPS: Bump x from 1.0.0 to 1.0.1',
});

describe('when called', () => {
  describe('and every commit is a Dependabot DEPS commit', () => {
    it('passes', () => {
      expect(
        checkDependencyOnlyRange({
          commits: [deps('a'), deps('b')],
          complete: true,
          diverged: false,
        }),
      ).toEqual({ pass: true });
    });
  });

  describe('and the range is empty', () => {
    it('fails with nothing to release', () => {
      expect(
        checkDependencyOnlyRange({
          commits: [],
          complete: true,
          diverged: false,
        }),
      ).toEqual({
        pass: false,
        reason: 'Nothing to release: main is at prod.',
      });
    });
  });

  describe('and a commit is by a person', () => {
    it('fails naming the commit', () => {
      const human = {
        sha: 'c0ffee1234567',
        authorLogin: 'rich',
        message: 'TLG-349: Updates stylelint\n\nBody text',
      };

      expect(
        checkDependencyOnlyRange({
          commits: [deps('a'), human],
          complete: true,
          diverged: false,
        }),
      ).toEqual({
        pass: false,
        reason:
          'Ticket work is waiting for release: c0ffee1 TLG-349: Updates stylelint',
      });
    });
  });

  describe('and a person used the DEPS prefix', () => {
    it('fails', () => {
      const result = checkDependencyOnlyRange({
        commits: [{ sha: 'd', authorLogin: 'rich', message: 'DEPS: Bump y' }],
        complete: true,
        diverged: false,
      });

      expect(result.pass).toBe(false);
    });
  });

  describe('and a Dependabot commit lacks the DEPS prefix', () => {
    it('fails', () => {
      const result = checkDependencyOnlyRange({
        commits: [
          { sha: 'e', authorLogin: 'dependabot[bot]', message: 'Bump z' },
        ],
        complete: true,
        diverged: false,
      });

      expect(result.pass).toBe(false);
    });
  });

  describe('and a commit has no linked GitHub author', () => {
    it('fails', () => {
      const result = checkDependencyOnlyRange({
        commits: [
          { sha: 'f', authorLogin: undefined, message: 'DEPS: Bump w' },
        ],
        complete: true,
        diverged: false,
      });

      expect(result.pass).toBe(false);
    });
  });

  describe('and the range was too long to read in full', () => {
    it('fails without judging the commits', () => {
      expect(
        checkDependencyOnlyRange({
          commits: [deps('a')],
          complete: false,
          diverged: false,
        }),
      ).toEqual({
        pass: false,
        reason:
          'The range is too long to check in one read; release it by hand.',
      });
    });
  });

  describe('and main does not contain prod', () => {
    it('fails without judging the commits', () => {
      expect(
        checkDependencyOnlyRange({
          commits: [deps('a')],
          complete: true,
          diverged: true,
        }),
      ).toEqual({
        pass: false,
        reason: 'Main does not contain the prod commit; release it by hand.',
      });
    });
  });
});

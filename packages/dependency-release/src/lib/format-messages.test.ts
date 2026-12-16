import {
  formatDryRunSummary,
  formatFailedAlert,
  formatReleasedAlert,
  formatSkipSummary,
} from './format-messages.js';

const repo = 'turn-IT-on/tlg-website-frontend';
const runUrl =
  'https://github.com/turn-IT-on/tlg-website-frontend/actions/runs/9';

const commits = [
  {
    sha: 'aaaaaaa1111',
    authorLogin: 'dependabot[bot]',
    message: 'DEPS: Bump astro from 6.1.0 to 6.1.1\n\nBody',
  },
  {
    sha: 'bbbbbbb2222',
    authorLogin: 'dependabot[bot]',
    message: 'DEPS: Bump semver from 6.3.1 to 6.3.2',
  },
];

const failed = (
  stage: 'checks' | 'staging' | 'production',
  tagMoved: boolean,
) =>
  formatFailedAlert({
    repo,
    stage,
    reason: 'Something broke.',
    runUrl,
    tagMoved,
  });

const headline = (stage: string) => [
  `:red_circle: Dependency release failed on ${stage}, turn-IT-on/tlg-website-frontend`,
  'Reason: Something broke.',
  `Run: ${runUrl}`,
];

describe('formatReleasedAlert', () => {
  describe('when called', () => {
    it('lists each shipped commit under the headline', () => {
      expect(formatReleasedAlert({ repo, commits })).toBe(
        [
          ':large_green_circle: Dependency release shipped to production, turn-IT-on/tlg-website-frontend',
          '• aaaaaaa DEPS: Bump astro from 6.1.0 to 6.1.1',
          '• bbbbbbb DEPS: Bump semver from 6.3.1 to 6.3.2',
        ].join('\n'),
      );
    });
  });
});

describe('formatDryRunSummary', () => {
  describe('when called', () => {
    it('lists each commit that would ship', () => {
      expect(formatDryRunSummary({ repo, commits })).toBe(
        [
          'Dry run: would release to production, turn-IT-on/tlg-website-frontend',
          '• aaaaaaa DEPS: Bump astro from 6.1.0 to 6.1.1',
          '• bbbbbbb DEPS: Bump semver from 6.3.1 to 6.3.2',
        ].join('\n'),
      );
    });
  });
});

describe('formatFailedAlert', () => {
  describe('when called', () => {
    describe('and the checks failed', () => {
      it('says nothing was released', () => {
        expect(failed('checks', false)).toBe(
          [...headline('checks'), 'Nothing was released.'].join('\n'),
        );
      });
    });

    describe('and staging failed after the staging tag moved', () => {
      it('says production is untouched and releases pause', () => {
        expect(failed('staging', true)).toBe(
          [
            ...headline('staging'),
            'Production is untouched. Staging is now ahead of prod, so releases pause until staging is re-tagged or fixed forward.',
          ].join('\n'),
        );
      });
    });

    describe('and staging failed before the staging tag moved', () => {
      it('says no tags were moved', () => {
        expect(failed('staging', false)).toBe(
          [
            ...headline('staging'),
            'Production is untouched and no tags were moved.',
          ].join('\n'),
        );
      });
    });

    describe('and production failed after the prod tag moved', () => {
      it('asks for production to be checked', () => {
        expect(failed('production', true)).toBe(
          [
            ...headline('production'),
            'The prod tag has moved. Check production and re-tag the last good commit if needed.',
          ].join('\n'),
        );
      });
    });

    describe('and production failed before the prod tag moved', () => {
      it('says staging has the release', () => {
        expect(failed('production', false)).toBe(
          [
            ...headline('production'),
            'Staging has the release. The prod tag was not moved.',
          ].join('\n'),
        );
      });
    });
  });
});

describe('formatSkipSummary', () => {
  describe('when called', () => {
    it('prefixes the reason', () => {
      expect(
        formatSkipSummary({ reason: 'Nothing to release: main is at prod.' }),
      ).toBe('Skipped: Nothing to release: main is at prod.');
    });
  });
});

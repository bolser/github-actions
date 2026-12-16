import type { RangeCommit } from './types.js';

type Stage = 'checks' | 'staging' | 'production';

interface formatReleasedAlertParams {
  repo: string;
  commits: RangeCommit[];
}

interface formatFailedAlertParams {
  repo: string;
  stage: Stage;
  reason: string;
  runUrl: string;
  tagMoved: boolean;
}

interface formatSkipSummaryParams {
  reason: string;
}

const subjectLine = ({ sha, message }: RangeCommit): string =>
  `• ${sha.slice(0, 7)} ${message.split('\n')[0]}`;

const formatReleasedAlert = ({
  repo,
  commits,
}: formatReleasedAlertParams): string =>
  [
    `:large_green_circle: Dependency release shipped to production, ${repo}`,
    ...commits.map(subjectLine),
  ].join('\n');

const formatDryRunSummary = ({
  repo,
  commits,
}: formatReleasedAlertParams): string =>
  [
    `Dry run: would release to production, ${repo}`,
    ...commits.map(subjectLine),
  ].join('\n');

const consequence = ({
  stage,
  tagMoved,
}: Pick<formatFailedAlertParams, 'stage' | 'tagMoved'>): string => {
  if (stage === 'checks') return 'Nothing was released.';
  if (stage === 'staging') {
    return tagMoved
      ? 'Production is untouched. Staging is now ahead of prod, so releases pause until staging is re-tagged or fixed forward.'
      : 'Production is untouched and no tags were moved.';
  }
  return tagMoved
    ? 'The prod tag has moved. Check production and re-tag the last good commit if needed.'
    : 'Staging has the release. The prod tag was not moved.';
};

const formatFailedAlert = ({
  repo,
  stage,
  reason,
  runUrl,
  tagMoved,
}: formatFailedAlertParams): string =>
  [
    `:red_circle: Dependency release failed on ${stage}, ${repo}`,
    `Reason: ${reason}`,
    `Run: ${runUrl}`,
    consequence({ stage, tagMoved }),
  ].join('\n');

const formatSkipSummary = ({ reason }: formatSkipSummaryParams): string =>
  `Skipped: ${reason}`;

export {
  formatDryRunSummary,
  formatFailedAlert,
  formatReleasedAlert,
  formatSkipSummary,
  type Stage,
};

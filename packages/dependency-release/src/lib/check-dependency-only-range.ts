import type { GateResult, RangeCommit } from './types.js';

interface checkDependencyOnlyRangeParams {
  commits: RangeCommit[];
  complete: boolean;
  diverged: boolean;
}

const isDependencyUpdate = ({ authorLogin, message }: RangeCommit): boolean =>
  authorLogin === 'dependabot[bot]' && message.startsWith('DEPS:');

const checkDependencyOnlyRange = ({
  commits,
  complete,
  diverged,
}: checkDependencyOnlyRangeParams): GateResult => {
  if (diverged) {
    return {
      pass: false,
      reason: 'Main does not contain the prod commit; release it by hand.',
    };
  }

  if (!complete) {
    return {
      pass: false,
      reason: 'The range is too long to check in one read; release it by hand.',
    };
  }

  if (commits.length === 0) {
    return { pass: false, reason: 'Nothing to release: main is at prod.' };
  }

  const blocker = commits.find((commit) => !isDependencyUpdate(commit));

  if (blocker) {
    const subject = blocker.message.split('\n')[0];

    return {
      pass: false,
      reason: `Ticket work is waiting for release: ${blocker.sha.slice(0, 7)} ${subject}`,
    };
  }

  return { pass: true };
};

export { checkDependencyOnlyRange };

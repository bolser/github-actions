import type { GateResult, WorkflowRun } from './types.js';

interface checkDevelopGreenParams {
  run: WorkflowRun | undefined;
  headSha: string;
}

const checkDevelopGreen = ({
  run,
  headSha,
}: checkDevelopGreenParams): GateResult => {
  const short = headSha.slice(0, 7);

  if (!run) {
    return { pass: false, reason: `No develop deploy found for ${short}.` };
  }

  if (run.status !== 'completed') {
    return {
      pass: false,
      reason: `The develop deploy for ${short} has not finished.`,
    };
  }

  if (run.conclusion !== 'success') {
    return {
      pass: false,
      reason: `The develop deploy for ${short} ended ${run.conclusion}.`,
    };
  }

  return { pass: true };
};

export { checkDevelopGreen };

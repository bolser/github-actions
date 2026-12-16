import type { GateResult, WorkflowRun } from './types.js';

interface checkNoDeployActiveParams {
  runs: WorkflowRun[];
}

const checkNoDeployActive = ({
  runs,
}: checkNoDeployActiveParams): GateResult => {
  const active = runs.find((run) => run.status !== 'completed');

  if (active) {
    return {
      pass: false,
      reason: `A ${active.workflow} run is active: ${active.htmlUrl}`,
    };
  }

  return { pass: true };
};

export { checkNoDeployActive };

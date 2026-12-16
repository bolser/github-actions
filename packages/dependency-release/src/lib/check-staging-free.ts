import type { GateResult } from './types.js';

interface checkStagingFreeParams {
  stagingSha: string;
  prodSha: string;
}

const checkStagingFree = ({
  stagingSha,
  prodSha,
}: checkStagingFreeParams): GateResult => {
  if (stagingSha === prodSha) return { pass: true };

  return {
    pass: false,
    reason: `Staging is in use: staging is at ${stagingSha.slice(0, 7)} and prod at ${prodSha.slice(0, 7)}.`,
  };
};

export { checkStagingFree };

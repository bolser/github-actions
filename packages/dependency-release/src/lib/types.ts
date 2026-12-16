interface RangeCommit {
  sha: string;
  authorLogin: string | undefined;
  message: string;
}

interface WorkflowRun {
  id: number;
  status:
    | 'queued'
    | 'in_progress'
    | 'completed'
    | 'waiting'
    | 'pending'
    | 'requested'
    | 'action_required';
  conclusion: string | null;
  headSha: string;
  createdAt: string;
  htmlUrl: string;
  workflow: string;
}

type GateResult = { pass: true } | { pass: false; reason: string };

interface SmokeTarget {
  url: string;
  text: string;
}

interface SmokeCheckFile {
  staging: SmokeTarget[];
  production: SmokeTarget[];
}

export type {
  GateResult,
  RangeCommit,
  SmokeCheckFile,
  SmokeTarget,
  WorkflowRun,
};

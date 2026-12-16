import type { Stage } from './format-messages.js';
import type { PageResponse } from './smoke-check.js';
import type { RangeCommit, WorkflowRun } from './types.js';

type Tag = 'staging' | 'prod';

interface ReleasePorts {
  headOfBranch: (params: { branch: string }) => Promise<string>;
  tagSha: (params: { tag: Tag }) => Promise<string>;
  commitsBetween: (params: { base: string; head: string }) => Promise<{
    commits: RangeCommit[];
    complete: boolean;
    diverged: boolean;
  }>;
  latestRun: (params: {
    workflow: string;
    headSha: string;
  }) => Promise<WorkflowRun | undefined>;
  activeRuns: (params: { workflows: string[] }) => Promise<WorkflowRun[]>;
  readFile: (params: { path: string; ref: string }) => Promise<string>;
  moveTag: (params: { tag: Tag; sha: string }) => Promise<void>;
  dispatchWorkflow: (params: {
    workflow: string;
    ref: string;
  }) => Promise<{ runId: number; htmlUrl: string }>;
  waitForRun: (params: {
    workflow: string;
    runId: number;
    timeoutMs: number;
  }) => Promise<WorkflowRun>;
  fetchPage: (params: { url: string }) => Promise<PageResponse>;
  postAlert: (params: { text: string }) => Promise<void>;
  writeSummary: (params: { text: string }) => Promise<void>;
}

interface ReleaseConfig {
  repo: string;
  runUrl: string;
  mainBranch: string;
  developWorkflow: string;
  stagingWorkflow: string;
  productionWorkflow: string;
  smokeCheckPath: string;
  dryRun: boolean;
}

type ReleaseOutcome =
  | { kind: 'skipped'; reason: string }
  | { kind: 'would-release'; commits: RangeCommit[] }
  | { kind: 'released'; commits: RangeCommit[] }
  | { kind: 'failed'; stage: Stage; reason: string };

export type { ReleaseConfig, ReleaseOutcome, ReleasePorts, Tag };

import type { ReleaseConfig, ReleasePorts, Tag } from './ports.js';
import type { PageResponse } from './smoke-check.js';
import type { RangeCommit, WorkflowRun } from './types.js';

const HEAD = 'a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1';
const PROD = 'b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2';
const RUN_IDS: Record<string, number> = {
  'deploy-staging.yml': 101,
  'deploy-prod.yml': 202,
};

interface TagMove {
  tag: Tag;
  sha: string;
}

interface FakeOptions {
  commits?: RangeCommit[];
  diverged?: boolean;
  staging?: string;
  activeRuns?: WorkflowRun[];
  smokeCheckJson?: string;
  readFileError?: Error;
  tagShaError?: Error;
  moveTagError?: Partial<Record<Tag, Error>>;
  dispatchError?: Partial<Record<string, Error>>;
  waitError?: Partial<Record<string, Error>>;
  runConclusion?: Partial<Record<string, string>>;
  pages?: Record<string, PageResponse>;
  tagMovedBeforeRelease?: TagMove;
  tagMovedAfterStaging?: TagMove;
}

interface RecordedArgs {
  commitsBetween: { base: string; head: string }[];
  latestRun: { workflow: string; headSha: string }[];
  readFile: { path: string; ref: string }[];
  waitForRun: { workflow: string; runId: number }[];
}

const config: ReleaseConfig = {
  repo: 'o/r',
  runUrl: 'https://github.com/o/r/actions/runs/1',
  mainBranch: 'main',
  developWorkflow: 'deploy-develop.yml',
  stagingWorkflow: 'deploy-staging.yml',
  productionWorkflow: 'deploy-prod.yml',
  smokeCheckPath: '.github/smoke-check.json',
  dryRun: false,
};

const smokeCheckJson = JSON.stringify({
  staging: [{ url: 'https://staging.example.org/', text: 'Welcome' }],
  production: [{ url: 'https://example.org/', text: 'Welcome' }],
});

const dependabotCommit: RangeCommit = {
  sha: HEAD,
  authorLogin: 'dependabot[bot]',
  message: 'DEPS: Bump astro from 6.1.0 to 6.1.1',
};

const completedRun = (workflow: string, conclusion: string): WorkflowRun => ({
  id: RUN_IDS[workflow] ?? 1,
  status: 'completed',
  conclusion,
  headSha: HEAD,
  createdAt: '2026-12-16T09:30:00Z',
  htmlUrl: `https://github.com/o/r/actions/runs/${RUN_IDS[workflow] ?? 1}`,
  workflow,
});

const createFakePorts = (options: FakeOptions = {}) => {
  const calls: string[] = [];
  const alerts: string[] = [];
  const summaries: string[] = [];
  const args: RecordedArgs = {
    commitsBetween: [],
    latestRun: [],
    readFile: [],
    waitForRun: [],
  };
  const tags: Record<Tag, string> = {
    staging: options.staging ?? PROD,
    prod: PROD,
  };
  const applyMove = (move: TagMove | undefined) => {
    if (move) tags[move.tag] = move.sha;
  };

  const ports: ReleasePorts = {
    headOfBranch: async () => HEAD,
    tagSha: async ({ tag }) => {
      if (options.tagShaError) throw options.tagShaError;
      return tags[tag];
    },
    commitsBetween: async (params) => {
      args.commitsBetween.push(params);
      return {
        commits: options.commits ?? [dependabotCommit],
        complete: true,
        diverged: options.diverged ?? false,
      };
    },
    latestRun: async (params) => {
      args.latestRun.push(params);
      return completedRun(params.workflow, 'success');
    },
    activeRuns: async () => options.activeRuns ?? [],
    readFile: async (params) => {
      args.readFile.push(params);
      applyMove(options.tagMovedBeforeRelease);
      if (options.readFileError) throw options.readFileError;
      return options.smokeCheckJson ?? smokeCheckJson;
    },
    moveTag: async ({ tag, sha }) => {
      const error = options.moveTagError?.[tag];
      if (error) throw error;
      calls.push(`moveTag ${tag} ${sha.slice(0, 7)}`);
      tags[tag] = sha;
    },
    dispatchWorkflow: async ({ workflow, ref }) => {
      const error = options.dispatchError?.[workflow];
      if (error) throw error;
      calls.push(`dispatch ${workflow} ${ref}`);
      const runId = RUN_IDS[workflow] ?? 1;
      return { runId, htmlUrl: `https://github.com/o/r/actions/runs/${runId}` };
    },
    waitForRun: async ({ workflow, runId }) => {
      args.waitForRun.push({ workflow, runId });
      const error = options.waitError?.[workflow];
      if (error) throw error;
      if (workflow === config.stagingWorkflow) {
        applyMove(options.tagMovedAfterStaging);
      }
      return completedRun(
        workflow,
        options.runConclusion?.[workflow] ?? 'success',
      );
    },
    fetchPage: async ({ url }) =>
      options.pages?.[url] ?? { status: 200, body: '<h1>Welcome</h1>' },
    postAlert: async ({ text }) => {
      alerts.push(text);
    },
    writeSummary: async ({ text }) => {
      summaries.push(text);
    },
  };

  return { ports, calls, alerts, summaries, args };
};

export { HEAD, PROD, config, createFakePorts, dependabotCommit };

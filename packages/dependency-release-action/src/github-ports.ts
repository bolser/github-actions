import type {
  RangeCommit,
  ReleasePorts,
  WorkflowRun,
} from '@bolser/dependency-release';

type GitHubRequest = (
  route: string,
  params?: Record<string, unknown>,
) => Promise<{ data: unknown }>;

type GitHubPorts = Omit<
  ReleasePorts,
  'fetchPage' | 'postAlert' | 'writeSummary'
>;

interface createGitHubPortsParams {
  request: GitHubRequest;
  owner: string;
  repo: string;
  pollMs: number;
  retryLimit: number;
  now: () => number;
  sleep: (params: { ms: number }) => Promise<void>;
}

interface ApiRun {
  id: number;
  status: WorkflowRun['status'];
  conclusion: string | null;
  head_sha: string;
  created_at: string;
  html_url: string;
}

interface ApiCommit {
  sha: string;
  author: { login: string } | null;
  commit: { message: string };
}

interface toRunParams {
  run: ApiRun;
  workflow: string;
}

const ACTIVE_STATUSES = new Set<WorkflowRun['status']>([
  'queued',
  'in_progress',
  'waiting',
  'pending',
  'requested',
  'action_required',
]);

const RUNS_ROUTE =
  'GET /repos/{owner}/{repo}/actions/workflows/{workflow_id}/runs';

const toRun = ({ run, workflow }: toRunParams): WorkflowRun => ({
  id: run.id,
  status: run.status,
  conclusion: run.conclusion,
  headSha: run.head_sha,
  createdAt: run.created_at,
  htmlUrl: run.html_url,
  workflow,
});

const toCommit = (commit: ApiCommit): RangeCommit => ({
  sha: commit.sha,
  authorLogin: commit.author?.login,
  message: commit.commit.message,
});

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const createGitHubPorts = ({
  request,
  owner,
  repo,
  pollMs,
  retryLimit,
  now,
  sleep,
}: createGitHubPortsParams): GitHubPorts => {
  const call = async <T>({
    route,
    params = {},
  }: {
    route: string;
    params?: Record<string, unknown>;
  }): Promise<T> =>
    (await request(route, { owner, repo, ...params })).data as T;

  const listRuns = async ({
    workflow,
    params,
  }: {
    workflow: string;
    params: Record<string, unknown>;
  }): Promise<WorkflowRun[]> => {
    const data = await call<{ workflow_runs: ApiRun[] }>({
      route: RUNS_ROUTE,
      params: { workflow_id: workflow, ...params },
    });
    return data.workflow_runs.map((run) => toRun({ run, workflow }));
  };

  return {
    headOfBranch: async ({ branch }) =>
      (
        await call<{ commit: { sha: string } }>({
          route: 'GET /repos/{owner}/{repo}/branches/{branch}',
          params: { branch },
        })
      ).commit.sha,

    tagSha: async ({ tag }) => {
      const { object } = await call<{ object: { type: string; sha: string } }>({
        route: 'GET /repos/{owner}/{repo}/git/ref/{ref}',
        params: { ref: `tags/${tag}` },
      });
      if (object.type !== 'tag') return object.sha;

      const annotated = await call<{ object: { sha: string } }>({
        route: 'GET /repos/{owner}/{repo}/git/tags/{tag_sha}',
        params: { tag_sha: object.sha },
      });
      return annotated.object.sha;
    },

    commitsBetween: async ({ base, head }) => {
      const data = await call<{
        status: string;
        total_commits: number;
        commits: ApiCommit[];
      }>({
        route: 'GET /repos/{owner}/{repo}/compare/{basehead}',
        params: { basehead: `${base}...${head}` },
      });

      return {
        commits: data.commits.map(toCommit),
        complete: data.total_commits === data.commits.length,
        diverged: data.status !== 'ahead' && data.status !== 'identical',
      };
    },

    latestRun: async ({ workflow, headSha }) =>
      (
        await listRuns({
          workflow,
          params: { head_sha: headSha, per_page: 1 },
        })
      )[0],

    activeRuns: async ({ workflows }) => {
      const lists = await Promise.all(
        workflows.map((workflow) =>
          listRuns({ workflow, params: { per_page: 20 } }),
        ),
      );
      return lists.flat().filter((run) => ACTIVE_STATUSES.has(run.status));
    },

    readFile: async ({ path, ref }) =>
      call<string>({
        route: 'GET /repos/{owner}/{repo}/contents/{path}',
        params: {
          path,
          ref,
          headers: { accept: 'application/vnd.github.raw+json' },
        },
      }),

    moveTag: async ({ tag, sha }) => {
      await call({
        route: 'PATCH /repos/{owner}/{repo}/git/refs/{ref}',
        params: { ref: `tags/${tag}`, sha, force: true },
      });
    },

    dispatchWorkflow: async ({ workflow, ref }) => {
      const data = await call<
        { workflow_run_id?: number; html_url?: string } | ''
      >({
        route:
          'POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches',
        params: { workflow_id: workflow, ref, return_run_details: true },
      });

      if (!data || typeof data.workflow_run_id !== 'number') {
        throw new Error(`GitHub did not return a run for ${workflow}.`);
      }

      return { runId: data.workflow_run_id, htmlUrl: data.html_url ?? '' };
    },

    waitForRun: async ({ workflow, runId, timeoutMs }) => {
      const startedAt = now();
      let failures = 0;

      while (now() - startedAt < timeoutMs) {
        try {
          const run = toRun({
            run: await call<ApiRun>({
              route: 'GET /repos/{owner}/{repo}/actions/runs/{run_id}',
              params: { run_id: runId },
            }),
            workflow,
          });
          failures = 0;
          if (run.status === 'completed') return run;
        } catch (error) {
          failures++;
          if (failures >= retryLimit) {
            throw new Error(
              `Could not read ${workflow} run ${runId} after ${failures} attempts: ${errorMessage(error)}`,
              { cause: error },
            );
          }
        }
        await sleep({ ms: pollMs });
      }

      throw new Error(`Timed out waiting for ${workflow}.`);
    },
  };
};

export { createGitHubPorts, type GitHubPorts, type GitHubRequest };

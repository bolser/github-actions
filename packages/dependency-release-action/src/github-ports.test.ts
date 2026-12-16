import { createGitHubPorts } from './github-ports.js';
import type { GitHubRequest } from './github-ports.js';

type Responder = (params: Record<string, unknown>) => unknown;

const fakeRequest = (routes: Record<string, Responder>) => {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const request: GitHubRequest = async (route, params = {}) => {
    calls.push({ route, params });
    const responder = routes[route];
    if (!responder) throw new Error(`unexpected ${route}`);
    return { data: responder(params) };
  };
  return { request, calls };
};

const runsRoute =
  'GET /repos/{owner}/{repo}/actions/workflows/{workflow_id}/runs';

const apiRun = (overrides: Record<string, unknown> = {}) => ({
  id: 11,
  status: 'completed',
  conclusion: 'success',
  head_sha: 'a1a1a1a',
  created_at: '2026-12-16T09:31:00Z',
  html_url: 'https://github.com/o/r/actions/runs/11',
  ...overrides,
});

const ports = (
  routes: Record<string, Responder>,
  clock: { now?: () => number } = {},
) => {
  const fake = fakeRequest(routes);
  return {
    ...fake,
    ports: createGitHubPorts({
      request: fake.request,
      owner: 'o',
      repo: 'r',
      pollMs: 0,
      now: clock.now ?? (() => Date.parse('2026-12-16T09:30:00Z')),
      sleep: async () => undefined,
      retryLimit: 3,
    }),
  };
};

describe('headOfBranch', () => {
  describe('when called', () => {
    it('returns the branch head commit', async () => {
      const { ports: github } = ports({
        'GET /repos/{owner}/{repo}/branches/{branch}': () => ({
          commit: { sha: 'h1h1h1h' },
        }),
      });

      expect(await github.headOfBranch({ branch: 'main' })).toBe('h1h1h1h');
    });
  });
});

describe('tagSha', () => {
  describe('when called', () => {
    describe('and the tag is lightweight', () => {
      it('returns the commit it points at', async () => {
        const { ports: github, calls } = ports({
          'GET /repos/{owner}/{repo}/git/ref/{ref}': () => ({
            object: { type: 'commit', sha: 'p1p1p1p' },
          }),
        });

        expect(await github.tagSha({ tag: 'prod' })).toBe('p1p1p1p');
        expect(calls[0].params).toMatchObject({ ref: 'tags/prod' });
      });
    });

    describe('and the tag is annotated', () => {
      it('returns the commit the tag object points at', async () => {
        const { ports: github } = ports({
          'GET /repos/{owner}/{repo}/git/ref/{ref}': () => ({
            object: { type: 'tag', sha: 't1t1t1t' },
          }),
          'GET /repos/{owner}/{repo}/git/tags/{tag_sha}': () => ({
            object: { type: 'commit', sha: 'p2p2p2p' },
          }),
        });

        expect(await github.tagSha({ tag: 'prod' })).toBe('p2p2p2p');
      });
    });
  });
});

describe('commitsBetween', () => {
  const compare = 'GET /repos/{owner}/{repo}/compare/{basehead}';

  describe('when called', () => {
    it('maps every commit', async () => {
      const { ports: github, calls } = ports({
        [compare]: () => ({
          status: 'ahead',
          total_commits: 2,
          commits: [
            {
              sha: 'c1',
              author: { login: 'dependabot[bot]' },
              commit: { message: 'DEPS: Bump a' },
            },
            { sha: 'c2', author: null, commit: { message: 'Manual' } },
          ],
        }),
      });

      expect(await github.commitsBetween({ base: 'p', head: 'h' })).toEqual({
        complete: true,
        diverged: false,
        commits: [
          {
            sha: 'c1',
            authorLogin: 'dependabot[bot]',
            message: 'DEPS: Bump a',
          },
          { sha: 'c2', authorLogin: undefined, message: 'Manual' },
        ],
      });
      expect(calls[0].params).toMatchObject({ basehead: 'p...h' });
    });

    describe('and there are more commits than one page lists', () => {
      it('reports the range as incomplete', async () => {
        const { ports: github } = ports({
          [compare]: () => ({
            status: 'ahead',
            total_commits: 300,
            commits: Array.from({ length: 250 }, (_, i) => ({
              sha: `c${i}`,
              author: { login: 'dependabot[bot]' },
              commit: { message: 'DEPS: Bump' },
            })),
          }),
        });

        expect(
          (await github.commitsBetween({ base: 'p', head: 'h' })).complete,
        ).toBe(false);
      });
    });

    describe('and main has diverged from prod', () => {
      it('reports the range as diverged', async () => {
        const { ports: github } = ports({
          [compare]: () => ({
            status: 'diverged',
            total_commits: 0,
            commits: [],
          }),
        });

        expect(
          (await github.commitsBetween({ base: 'p', head: 'h' })).diverged,
        ).toBe(true);
      });
    });
  });
});

describe('latestRun', () => {
  describe('when called', () => {
    it('returns the newest run for the commit', async () => {
      const { ports: github, calls } = ports({
        [runsRoute]: () => ({ workflow_runs: [apiRun()] }),
      });

      expect(
        await github.latestRun({
          workflow: 'deploy-develop.yml',
          headSha: 'a1a1a1a',
        }),
      ).toEqual({
        id: 11,
        status: 'completed',
        conclusion: 'success',
        headSha: 'a1a1a1a',
        createdAt: '2026-12-16T09:31:00Z',
        htmlUrl: 'https://github.com/o/r/actions/runs/11',
        workflow: 'deploy-develop.yml',
      });
      expect(calls[0].params).toMatchObject({
        workflow_id: 'deploy-develop.yml',
        head_sha: 'a1a1a1a',
        per_page: 1,
      });
    });

    describe('and there is no run', () => {
      it('returns undefined', async () => {
        const { ports: github } = ports({
          [runsRoute]: () => ({ workflow_runs: [] }),
        });

        expect(
          await github.latestRun({
            workflow: 'deploy-develop.yml',
            headSha: 'x',
          }),
        ).toBeUndefined();
      });
    });
  });
});

describe('activeRuns', () => {
  describe('when called', () => {
    it('returns only runs that have not completed, from every workflow', async () => {
      const { ports: github } = ports({
        [runsRoute]: ({ workflow_id }) => ({
          workflow_runs:
            workflow_id === 'deploy-staging.yml'
              ? [
                  apiRun({ id: 1 }),
                  apiRun({ id: 2, status: 'queued', conclusion: null }),
                ]
              : [
                  apiRun({ id: 3, status: 'in_progress', conclusion: null }),
                  apiRun({
                    id: 4,
                    status: 'action_required',
                    conclusion: null,
                  }),
                ],
        }),
      });

      const active = await github.activeRuns({
        workflows: ['deploy-staging.yml', 'deploy-prod.yml'],
      });

      expect(active.map(({ id, workflow }) => ({ id, workflow }))).toEqual([
        { id: 2, workflow: 'deploy-staging.yml' },
        { id: 3, workflow: 'deploy-prod.yml' },
        { id: 4, workflow: 'deploy-prod.yml' },
      ]);
    });
  });
});

describe('readFile', () => {
  describe('when called', () => {
    it('returns the raw file at the given commit', async () => {
      const { ports: github, calls } = ports({
        'GET /repos/{owner}/{repo}/contents/{path}': () => '{"staging":[]}',
      });

      expect(
        await github.readFile({ path: '.github/smoke-check.json', ref: 'h' }),
      ).toBe('{"staging":[]}');
      expect(calls[0].params).toMatchObject({
        path: '.github/smoke-check.json',
        ref: 'h',
        headers: { accept: 'application/vnd.github.raw+json' },
      });
    });
  });
});

describe('moveTag', () => {
  describe('when called', () => {
    it('force-updates the tag ref', async () => {
      const { ports: github, calls } = ports({
        'PATCH /repos/{owner}/{repo}/git/refs/{ref}': () => ({}),
      });

      await github.moveTag({ tag: 'staging', sha: 'h1' });

      expect(calls[0].params).toMatchObject({
        ref: 'tags/staging',
        sha: 'h1',
        force: true,
      });
    });
  });
});

describe('dispatchWorkflow', () => {
  const dispatch =
    'POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches';

  describe('when called', () => {
    it('dispatches on the tag asking for the run details', async () => {
      const { ports: github, calls } = ports({
        [dispatch]: () => ({
          workflow_run_id: 42,
          html_url: 'https://github.com/o/r/actions/runs/42',
        }),
      });

      await github.dispatchWorkflow({
        workflow: 'deploy-staging.yml',
        ref: 'staging',
      });

      expect(calls[0].params).toMatchObject({
        workflow_id: 'deploy-staging.yml',
        ref: 'staging',
        return_run_details: true,
      });
    });

    it('returns the run it started', async () => {
      const { ports: github } = ports({
        [dispatch]: () => ({
          workflow_run_id: 42,
          html_url: 'https://github.com/o/r/actions/runs/42',
        }),
      });

      expect(
        await github.dispatchWorkflow({
          workflow: 'deploy-staging.yml',
          ref: 'staging',
        }),
      ).toEqual({
        runId: 42,
        htmlUrl: 'https://github.com/o/r/actions/runs/42',
      });
    });

    describe('and GitHub returns no run details', () => {
      it('throws', async () => {
        const { ports: github } = ports({ [dispatch]: () => '' });

        await expect(
          github.dispatchWorkflow({
            workflow: 'deploy-staging.yml',
            ref: 'staging',
          }),
        ).rejects.toThrow(
          'GitHub did not return a run for deploy-staging.yml.',
        );
      });
    });
  });
});

describe('waitForRun', () => {
  const runRoute = 'GET /repos/{owner}/{repo}/actions/runs/{run_id}';

  describe('when called', () => {
    describe('and the run is still in progress', () => {
      it('waits until it completes', async () => {
        let polls = 0;
        const { ports: github, calls } = ports({
          [runRoute]: () => {
            polls++;
            return polls < 3
              ? apiRun({ id: 42, status: 'in_progress', conclusion: null })
              : apiRun({ id: 42, conclusion: 'failure' });
          },
        });

        const run = await github.waitForRun({
          workflow: 'deploy-staging.yml',
          runId: 42,
          timeoutMs: 60_000,
        });

        expect(run).toMatchObject({
          id: 42,
          conclusion: 'failure',
          workflow: 'deploy-staging.yml',
        });
        expect(calls[0].params).toMatchObject({ run_id: 42 });
      });
    });

    describe('and a poll fails', () => {
      it('retries and returns the completed run', async () => {
        let polls = 0;
        const { ports: github } = ports({
          [runRoute]: () => {
            polls++;
            if (polls === 1) throw new Error('Bad Gateway');
            return apiRun({ id: 42 });
          },
        });

        expect(
          (
            await github.waitForRun({
              workflow: 'deploy-staging.yml',
              runId: 42,
              timeoutMs: 60_000,
            })
          ).conclusion,
        ).toBe('success');
      });
    });

    describe('and polls keep failing', () => {
      it('rejects with the last error after the retry limit', async () => {
        const { ports: github } = ports({
          [runRoute]: () => {
            throw new Error('Bad Gateway');
          },
        });

        await expect(
          github.waitForRun({
            workflow: 'deploy-staging.yml',
            runId: 42,
            timeoutMs: 60_000,
          }),
        ).rejects.toThrow(
          'Could not read deploy-staging.yml run 42 after 3 attempts: Bad Gateway',
        );
      });
    });

    describe('and the run does not finish before the timeout', () => {
      it('rejects', async () => {
        let time = Date.parse('2026-12-16T09:30:00Z');
        const { ports: github } = ports(
          {
            [runRoute]: () =>
              apiRun({ id: 42, status: 'in_progress', conclusion: null }),
          },
          {
            now: () => {
              time += 1000;
              return time;
            },
          },
        );

        await expect(
          github.waitForRun({
            workflow: 'deploy-staging.yml',
            runId: 42,
            timeoutMs: 5000,
          }),
        ).rejects.toThrow('Timed out waiting for deploy-staging.yml.');
      });
    });
  });
});

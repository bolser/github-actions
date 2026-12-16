import {
  HEAD,
  PROD,
  config,
  createFakePorts,
  dependabotCommit,
} from './fake-ports.js';
import { runRelease } from './run-release.js';

const ticketCommit = {
  sha: 'c3c3c3c3c3c3c3c3c3c3',
  authorLogin: 'rich',
  message: 'TLG-349: Updates stylelint',
};

const release = (ports: Parameters<typeof runRelease>[0]['ports']) =>
  runRelease({ ports, config, smokeWaitMs: 0 });

const fullRelease = [
  'moveTag staging a1a1a1a',
  'dispatch deploy-staging.yml staging',
  'moveTag prod a1a1a1a',
  'dispatch deploy-prod.yml prod',
];

describe('when called', () => {
  describe('and every gate passes', () => {
    it('releases the candidate', async () => {
      const { ports } = createFakePorts();

      expect(await release(ports)).toEqual({
        kind: 'released',
        commits: [dependabotCommit],
      });
    });

    it('moves staging, deploys it, then moves prod and deploys it', async () => {
      const { ports, calls } = createFakePorts();

      await release(ports);

      expect(calls).toEqual(fullRelease);
    });

    it('checks the range from prod to the head of main', async () => {
      const { ports, args } = createFakePorts();

      await release(ports);

      expect(args.commitsBetween).toEqual([{ base: PROD, head: HEAD }]);
    });

    it('checks the develop deploy of the head of main', async () => {
      const { ports, args } = createFakePorts();

      await release(ports);

      expect(args.latestRun).toEqual([
        { workflow: 'deploy-develop.yml', headSha: HEAD },
      ]);
    });

    it('reads the smoke-check file at the head of main', async () => {
      const { ports, args } = createFakePorts();

      await release(ports);

      expect(args.readFile).toEqual([
        { path: '.github/smoke-check.json', ref: HEAD },
      ]);
    });

    it('waits on the runs its own dispatches started', async () => {
      const { ports, args } = createFakePorts();

      await release(ports);

      expect(args.waitForRun).toEqual([
        { workflow: 'deploy-staging.yml', runId: 101 },
        { workflow: 'deploy-prod.yml', runId: 202 },
      ]);
    });

    it('posts one released alert', async () => {
      const { ports, alerts } = createFakePorts();

      await release(ports);

      expect(alerts).toEqual([
        ':large_green_circle: Dependency release shipped to production, o/r\n• a1a1a1a DEPS: Bump astro from 6.1.0 to 6.1.1',
      ]);
    });
  });

  describe('and ticket work is in the range', () => {
    it('skips without touching anything', async () => {
      const { ports, calls, alerts } = createFakePorts({
        commits: [dependabotCommit, ticketCommit],
      });

      expect(await release(ports)).toEqual({
        kind: 'skipped',
        reason:
          'Ticket work is waiting for release: c3c3c3c TLG-349: Updates stylelint',
      });
      expect(calls).toEqual([]);
      expect(alerts).toEqual([]);
    });

    it('writes the skip summary', async () => {
      const { ports, summaries } = createFakePorts({
        commits: [ticketCommit],
      });

      await release(ports);

      expect(summaries).toEqual([
        'Skipped: Ticket work is waiting for release: c3c3c3c TLG-349: Updates stylelint',
      ]);
    });
  });

  describe('and main does not contain prod', () => {
    it('skips', async () => {
      const { ports, calls } = createFakePorts({ diverged: true });

      expect(await release(ports)).toEqual({
        kind: 'skipped',
        reason: 'Main does not contain the prod commit; release it by hand.',
      });
      expect(calls).toEqual([]);
    });
  });

  describe('and staging is in use', () => {
    it('skips', async () => {
      const { ports, calls } = createFakePorts({ staging: HEAD });

      expect((await release(ports)).kind).toBe('skipped');
      expect(calls).toEqual([]);
    });
  });

  describe('and dry run is on', () => {
    it('reports what would ship without moving or deploying', async () => {
      const { ports, calls, alerts, summaries } = createFakePorts();

      expect(
        await runRelease({
          ports,
          config: { ...config, dryRun: true },
          smokeWaitMs: 0,
        }),
      ).toEqual({ kind: 'would-release', commits: [dependabotCommit] });
      expect(calls).toEqual([]);
      expect(alerts).toEqual([]);
      expect(summaries).toEqual([
        'Dry run: would release to production, o/r\n• a1a1a1a DEPS: Bump astro from 6.1.0 to 6.1.1',
      ]);
    });
  });

  describe('and a deploy run is active', () => {
    it('skips', async () => {
      const { ports, calls } = createFakePorts({
        activeRuns: [
          {
            id: 4,
            status: 'in_progress',
            conclusion: null,
            headSha: HEAD,
            createdAt: '2026-12-16T09:29:00Z',
            htmlUrl: 'https://github.com/o/r/actions/runs/4',
            workflow: 'deploy-prod.yml',
          },
        ],
      });

      expect(await release(ports)).toEqual({
        kind: 'skipped',
        reason:
          'A deploy-prod.yml run is active: https://github.com/o/r/actions/runs/4',
      });
      expect(calls).toEqual([]);
    });
  });

  describe('and GitHub cannot be read during the checks', () => {
    it('fails on the checks and alerts', async () => {
      const { ports, calls, alerts } = createFakePorts({
        tagShaError: new Error('Bad credentials'),
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'checks',
        reason: 'Bad credentials',
      });
      expect(calls).toEqual([]);
      expect(alerts).toHaveLength(1);
    });
  });

  describe('and the smoke-check file is missing', () => {
    it('fails on the checks naming the file', async () => {
      const { ports, calls, alerts } = createFakePorts({
        readFileError: new Error('Not Found'),
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'checks',
        reason: '.github/smoke-check.json: Not Found',
      });
      expect(calls).toEqual([]);
      expect(alerts).toHaveLength(1);
    });
  });

  describe('and the smoke-check file has no production list', () => {
    it('fails on the checks naming the file', async () => {
      const { ports, calls } = createFakePorts({
        smokeCheckJson: JSON.stringify({
          staging: [{ url: 'https://staging.example.org/', text: 'Welcome' }],
        }),
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'checks',
        reason:
          '.github/smoke-check.json: Smoke-check file needs at least one staging and one production URL.',
      });
      expect(calls).toEqual([]);
    });
  });

  describe('and the prod tag moves after the checks', () => {
    it('fails on staging without moving any tag', async () => {
      const { ports, calls, alerts } = createFakePorts({
        tagMovedBeforeRelease: { tag: 'prod', sha: 'd4d4d4d4d4' },
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'staging',
        reason: 'A tag moved during the run.',
      });
      expect(calls).toEqual([]);
      expect(alerts[0]).toContain('no tags were moved');
    });
  });

  describe('and the staging tag moves after the checks', () => {
    it('fails on staging without moving any tag', async () => {
      const { ports, calls } = createFakePorts({
        tagMovedBeforeRelease: { tag: 'staging', sha: 'e5e5e5e5e5' },
      });

      expect(await release(ports)).toMatchObject({
        kind: 'failed',
        stage: 'staging',
      });
      expect(calls).toEqual([]);
    });
  });

  describe('and the prod tag moves while staging deploys', () => {
    it('fails on production without moving prod', async () => {
      const { ports, calls, alerts } = createFakePorts({
        tagMovedAfterStaging: { tag: 'prod', sha: 'f6f6f6f6f6' },
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'production',
        reason: 'A tag moved during the run.',
      });
      expect(calls).not.toContain('moveTag prod a1a1a1a');
      expect(alerts).toEqual([
        expect.stringContaining('The prod tag was not moved.'),
      ]);
    });
  });

  describe('and the staging tag cannot be moved', () => {
    it('fails on staging saying no tags were moved', async () => {
      const { ports, alerts } = createFakePorts({
        moveTagError: { staging: new Error('Resource not accessible') },
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'staging',
        reason: 'The staging tag was not moved: Resource not accessible',
      });
      expect(alerts[0]).toContain('no tags were moved');
    });
  });

  describe('and the staging deploy cannot be started', () => {
    it('fails on staging saying the tag moved', async () => {
      const { ports, calls, alerts } = createFakePorts({
        dispatchError: {
          'deploy-staging.yml': new Error(
            "Workflow does not have 'workflow_dispatch' trigger",
          ),
        },
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'staging',
        reason:
          "The staging tag moved to a1a1a1a but deploy-staging.yml was not started: Workflow does not have 'workflow_dispatch' trigger",
      });
      expect(calls).toEqual(['moveTag staging a1a1a1a']);
      expect(alerts[0]).toContain('Staging is now ahead of prod');
    });
  });

  describe('and the staging deploy fails', () => {
    it('fails on staging and never moves prod', async () => {
      const { ports, calls } = createFakePorts({
        runConclusion: { 'deploy-staging.yml': 'failure' },
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'staging',
        reason:
          'deploy-staging.yml ended failure: https://github.com/o/r/actions/runs/101',
      });
      expect(calls).not.toContain('moveTag prod a1a1a1a');
    });

    it('alerts that production is untouched', async () => {
      const { ports, alerts } = createFakePorts({
        runConclusion: { 'deploy-staging.yml': 'failure' },
      });

      await release(ports);

      expect(alerts[0]).toContain('Production is untouched.');
    });
  });

  describe('and the staging deploy does not finish in time', () => {
    it('fails on staging naming the run', async () => {
      const { ports, alerts } = createFakePorts({
        waitError: {
          'deploy-staging.yml': new Error(
            'Timed out waiting for deploy-staging.yml.',
          ),
        },
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'staging',
        reason:
          'deploy-staging.yml did not finish: Timed out waiting for deploy-staging.yml. https://github.com/o/r/actions/runs/101',
      });
      expect(alerts).toHaveLength(1);
    });
  });

  describe('and the staging smoke check fails', () => {
    it('fails on staging and never moves prod', async () => {
      const { ports, calls } = createFakePorts({
        pages: { 'https://staging.example.org/': { status: 502, body: '' } },
      });

      expect(await release(ports)).toMatchObject({
        kind: 'failed',
        stage: 'staging',
      });
      expect(calls).not.toContain('moveTag prod a1a1a1a');
    });
  });

  describe('and the production smoke check fails', () => {
    it('fails on production without moving anything back', async () => {
      const { ports, calls, alerts } = createFakePorts({
        pages: { 'https://example.org/': { status: 500, body: '' } },
      });

      expect(await release(ports)).toEqual({
        kind: 'failed',
        stage: 'production',
        reason: 'https://example.org/ returned 500.',
      });
      expect(calls).toEqual(fullRelease);
      expect(alerts).toEqual([
        expect.stringContaining('The prod tag has moved.'),
      ]);
    });
  });
});

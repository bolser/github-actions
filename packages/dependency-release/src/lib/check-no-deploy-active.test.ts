import { checkNoDeployActive } from './check-no-deploy-active.js';
import type { WorkflowRun } from './types.js';

const run = (overrides: Partial<WorkflowRun>): WorkflowRun => ({
  id: 7,
  status: 'completed',
  conclusion: 'success',
  headSha: 'ddddddd444',
  createdAt: '2026-12-16T09:00:00Z',
  htmlUrl: 'https://github.com/o/r/actions/runs/7',
  workflow: 'deploy-staging.yml',
  ...overrides,
});

describe('when called', () => {
  describe('and no deploy runs are listed', () => {
    it('passes', () => {
      expect(checkNoDeployActive({ runs: [] })).toEqual({ pass: true });
    });
  });

  describe('and every listed run has completed', () => {
    it('passes', () => {
      expect(checkNoDeployActive({ runs: [run({})] })).toEqual({ pass: true });
    });
  });

  describe('and a deploy run is queued', () => {
    it('fails naming the run', () => {
      expect(
        checkNoDeployActive({
          runs: [
            run({}),
            run({
              status: 'queued',
              conclusion: null,
              workflow: 'deploy-prod.yml',
              htmlUrl: 'https://github.com/o/r/actions/runs/8',
            }),
          ],
        }),
      ).toEqual({
        pass: false,
        reason:
          'A deploy-prod.yml run is active: https://github.com/o/r/actions/runs/8',
      });
    });
  });

  describe('and a deploy run is in progress', () => {
    it('fails', () => {
      const result = checkNoDeployActive({
        runs: [run({ status: 'in_progress', conclusion: null })],
      });

      expect(result.pass).toBe(false);
    });
  });
});

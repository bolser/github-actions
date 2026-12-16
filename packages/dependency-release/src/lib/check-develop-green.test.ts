import { checkDevelopGreen } from './check-develop-green.js';
import type { WorkflowRun } from './types.js';

const run = (overrides: Partial<WorkflowRun>): WorkflowRun => ({
  id: 1,
  status: 'completed',
  conclusion: 'success',
  headSha: 'ccccccc333',
  createdAt: '2026-12-16T09:00:00Z',
  htmlUrl: 'https://github.com/o/r/actions/runs/1',
  workflow: 'deploy-develop.yml',
  ...overrides,
});

describe('when called', () => {
  describe('and the develop deploy succeeded', () => {
    it('passes', () => {
      expect(
        checkDevelopGreen({ run: run({}), headSha: 'ccccccc333' }),
      ).toEqual({ pass: true });
    });
  });

  describe('and there is no develop deploy for the commit', () => {
    it('fails', () => {
      expect(
        checkDevelopGreen({ run: undefined, headSha: 'ccccccc333' }),
      ).toEqual({
        pass: false,
        reason: 'No develop deploy found for ccccccc.',
      });
    });
  });

  describe('and the develop deploy is still running', () => {
    it('fails', () => {
      expect(
        checkDevelopGreen({
          run: run({ status: 'in_progress', conclusion: null }),
          headSha: 'ccccccc333',
        }),
      ).toEqual({
        pass: false,
        reason: 'The develop deploy for ccccccc has not finished.',
      });
    });
  });

  describe('and the develop deploy failed', () => {
    it('fails naming the conclusion', () => {
      expect(
        checkDevelopGreen({
          run: run({ conclusion: 'failure' }),
          headSha: 'ccccccc333',
        }),
      ).toEqual({
        pass: false,
        reason: 'The develop deploy for ccccccc ended failure.',
      });
    });
  });

  describe('and the develop deploy was cancelled', () => {
    it('fails naming the conclusion', () => {
      expect(
        checkDevelopGreen({
          run: run({ conclusion: 'cancelled' }),
          headSha: 'ccccccc333',
        }),
      ).toEqual({
        pass: false,
        reason: 'The develop deploy for ccccccc ended cancelled.',
      });
    });
  });
});

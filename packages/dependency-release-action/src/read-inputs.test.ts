import { readInputs } from './read-inputs.js';

const getter =
  (values: Record<string, string>) =>
  (name: string): string =>
    values[name] ?? '';

const required = {
  'github-token': 'token-value',
  'slack-webhook-url': 'https://hooks.slack.com/services/x',
  repo: 'turn-IT-on/tlg-website-frontend',
  'run-url':
    'https://github.com/turn-IT-on/tlg-website-frontend/actions/runs/1',
};

describe('when called', () => {
  describe('and only the required inputs are given', () => {
    it('applies the defaults', () => {
      expect(readInputs({ get: getter(required) })).toEqual({
        token: 'token-value',
        slackWebhookUrl: 'https://hooks.slack.com/services/x',
        owner: 'turn-IT-on',
        config: {
          repo: 'turn-IT-on/tlg-website-frontend',
          runUrl:
            'https://github.com/turn-IT-on/tlg-website-frontend/actions/runs/1',
          mainBranch: 'main',
          developWorkflow: 'deploy-develop.yml',
          stagingWorkflow: 'deploy-staging.yml',
          productionWorkflow: 'deploy-prod.yml',
          smokeCheckPath: '.github/smoke-check.json',
          dryRun: false,
        },
        repoName: 'tlg-website-frontend',
      });
    });
  });

  describe('and the optional inputs are given', () => {
    it('uses them', () => {
      const inputs = readInputs({
        get: getter({
          ...required,
          'main-branch': 'trunk',
          'develop-workflow': 'develop.yml',
          'staging-workflow': 'staging.yml',
          'production-workflow': 'production.yml',
          'smoke-check-file': 'smoke.json',
        }),
      });

      expect(inputs.config).toMatchObject({
        mainBranch: 'trunk',
        developWorkflow: 'develop.yml',
        stagingWorkflow: 'staging.yml',
        productionWorkflow: 'production.yml',
        smokeCheckPath: 'smoke.json',
      });
    });
  });

  describe('and dry-run is true', () => {
    it('turns dry run on', () => {
      expect(
        readInputs({ get: getter({ ...required, 'dry-run': 'true' }) }).config
          .dryRun,
      ).toBe(true);
    });
  });

  describe('and dry-run is anything else', () => {
    it('leaves dry run off', () => {
      expect(
        readInputs({ get: getter({ ...required, 'dry-run': 'yes' }) }).config
          .dryRun,
      ).toBe(false);
    });
  });

  describe('and the Slack webhook is missing', () => {
    it('throws', () => {
      expect(() =>
        readInputs({
          get: getter({ ...required, 'slack-webhook-url': '' }),
        }),
      ).toThrow('slack-webhook-url is required.');
    });
  });

  describe('and the token is missing', () => {
    it('throws', () => {
      expect(() =>
        readInputs({ get: getter({ ...required, 'github-token': '' }) }),
      ).toThrow('github-token is required.');
    });
  });

  describe('and the repo has no owner', () => {
    it('throws', () => {
      expect(() =>
        readInputs({
          get: getter({ ...required, repo: 'tlg-website-frontend' }),
        }),
      ).toThrow('repo must be owner/name.');
    });
  });
});

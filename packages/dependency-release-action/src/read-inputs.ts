import type { ReleaseConfig } from '@bolser/dependency-release';

interface ActionInputs {
  token: string;
  slackWebhookUrl: string;
  owner: string;
  repoName: string;
  config: ReleaseConfig;
}

interface readInputsParams {
  get: (name: string) => string;
}

const readInputs = ({ get }: readInputsParams): ActionInputs => {
  const required = (name: string): string => {
    const value = get(name).trim();
    if (!value) throw new Error(`${name} is required.`);
    return value;
  };
  const optional = (name: string, fallback: string): string =>
    get(name).trim() || fallback;

  const repo = required('repo');
  const [owner, repoName, ...rest] = repo.split('/');
  if (!owner || !repoName || rest.length > 0) {
    throw new Error('repo must be owner/name.');
  }

  return {
    token: required('github-token'),
    slackWebhookUrl: required('slack-webhook-url'),
    owner,
    repoName,
    config: {
      repo,
      runUrl: required('run-url'),
      mainBranch: optional('main-branch', 'main'),
      developWorkflow: optional('develop-workflow', 'deploy-develop.yml'),
      stagingWorkflow: optional('staging-workflow', 'deploy-staging.yml'),
      productionWorkflow: optional('production-workflow', 'deploy-prod.yml'),
      smokeCheckPath: optional('smoke-check-file', '.github/smoke-check.json'),
      dryRun: get('dry-run').trim() === 'true',
    },
  };
};

export { readInputs, type ActionInputs };

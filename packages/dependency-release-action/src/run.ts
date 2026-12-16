import { runRelease } from '@bolser/dependency-release';
import type { ReleaseOutcome } from '@bolser/dependency-release';
import { request } from '@octokit/request';
import { createGitHubPorts } from './github-ports.js';
import type { ActionInputs } from './read-inputs.js';
import { postSlack } from './slack.js';

interface runParams {
  inputs: ActionInputs;
  writeSummary: (params: { text: string }) => Promise<void>;
}

const PAGE_TIMEOUT_MS = 30_000;
const POLL_MS = 15_000;
const POLL_RETRY_LIMIT = 5;

const run = async ({
  inputs,
  writeSummary,
}: runParams): Promise<ReleaseOutcome> => {
  const github = createGitHubPorts({
    request: request.defaults({
      headers: { authorization: `token ${inputs.token}` },
    }),
    owner: inputs.owner,
    repo: inputs.repoName,
    pollMs: POLL_MS,
    retryLimit: POLL_RETRY_LIMIT,
    now: () => Date.now(),
    sleep: ({ ms }) => new Promise((resolve) => setTimeout(resolve, ms)),
  });

  return runRelease({
    config: inputs.config,
    ports: {
      ...github,
      fetchPage: async ({ url }) => {
        const response = await fetch(url, {
          redirect: 'follow',
          signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
        });
        return { status: response.status, body: await response.text() };
      },
      postAlert: ({ text }) =>
        postSlack({ webhookUrl: inputs.slackWebhookUrl, text, fetchFn: fetch }),
      writeSummary,
    },
  });
};

export { run };

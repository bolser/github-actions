import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  createFetchText,
  readDeployedCommit,
  type DeployedCommit,
} from '@bolser/commit-json';
import { checkoutCommit } from './checkout-commit.js';
import type { ActionInputs } from './read-inputs.js';

const execFileAsync = promisify(execFile);

interface runParams {
  inputs: ActionInputs;
}

const run = async ({ inputs }: runParams): Promise<DeployedCommit> => {
  const deployed = await readDeployedCommit({
    url: inputs.url,
    fetchText: createFetchText({ timeoutMs: 20_000 }),
    nonce: () => String(Date.now()),
  });

  if (inputs.checkout) {
    await checkoutCommit({
      commit: deployed.commit,
      git: async ({ args }) => (await execFileAsync('git', args)).stdout,
    });
  }

  return deployed;
};

export { run };

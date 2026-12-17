import * as core from '@actions/core';
import { readInputs } from './read-inputs.js';
import { run } from './run.js';

const main = async (): Promise<void> => {
  try {
    const { commit, builtAt } = await run({
      inputs: readInputs({ get: (name) => core.getInput(name) }),
    });

    core.info(`Deployed commit: ${commit}, built at ${builtAt ?? 'unknown'}`);
    core.setOutput('commit', commit);
    core.setOutput('built-at', builtAt ?? '');
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
  }
};

void main();

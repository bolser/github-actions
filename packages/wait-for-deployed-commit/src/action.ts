import * as core from '@actions/core';
import { readInputs } from './read-inputs.js';
import { run } from './run.js';

const environmentInputs: Record<string, string> = {
  'github-sha': process.env['GITHUB_SHA'] ?? '',
};

const main = async (): Promise<void> => {
  try {
    const result = await run({
      inputs: readInputs({
        get: (name) => environmentInputs[name] ?? core.getInput(name),
      }),
    });

    if (!result.ok) {
      core.setFailed(result.reason);
      return;
    }

    core.info(
      `Serving ${result.commit}, built at ${result.builtAt ?? 'unknown'}`,
    );
    core.setOutput('commit', result.commit);
    core.setOutput('built-at', result.builtAt ?? '');
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
  }
};

void main();

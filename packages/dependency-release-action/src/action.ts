import * as core from '@actions/core';
import { readInputs } from './read-inputs.js';
import { run } from './run.js';

const environmentInputs: Record<string, string> = {
  repo: process.env['GITHUB_REPOSITORY'] ?? '',
  'run-url': `${process.env['GITHUB_SERVER_URL']}/${process.env['GITHUB_REPOSITORY']}/actions/runs/${process.env['GITHUB_RUN_ID']}`,
};

const main = async (): Promise<void> => {
  try {
    const inputs = readInputs({
      get: (name) => environmentInputs[name] ?? core.getInput(name),
    });
    const outcome = await run({
      inputs,
      writeSummary: async ({ text }) => {
        await core.summary.addCodeBlock(text).write();
      },
    });

    core.info(`Outcome: ${outcome.kind}`);
    if (outcome.kind === 'failed') core.setFailed(outcome.reason);
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
  }
};

void main();

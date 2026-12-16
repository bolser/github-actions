import { parseArgs } from 'node:util';
import { readInputs } from './read-inputs.js';
import { run } from './run.js';

const environmentInputs: Record<string, string> = {
  'github-token': process.env['GITHUB_TOKEN'] ?? '',
  'slack-webhook-url': process.env['SLACK_WEBHOOK_URL'] ?? '',
};

const main = async (): Promise<void> => {
  try {
    const { values } = parseArgs({
      options: {
        repo: { type: 'string' },
        'run-url': { type: 'string', default: 'local run' },
        'main-branch': { type: 'string' },
        'develop-workflow': { type: 'string' },
        'staging-workflow': { type: 'string' },
        'production-workflow': { type: 'string' },
        'smoke-check-file': { type: 'string' },
        'dry-run': { type: 'boolean', default: false },
      },
    });

    const inputs = readInputs({
      get: (name) => {
        if (name in environmentInputs) return environmentInputs[name];
        const value = values[name as keyof typeof values];
        return value === undefined ? '' : String(value);
      },
    });
    const outcome = await run({
      inputs,
      writeSummary: async ({ text }) => {
        console.log(text);
      },
    });

    console.log(`Outcome: ${outcome.kind}`);
    if (outcome.kind === 'failed') process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
};

void main();

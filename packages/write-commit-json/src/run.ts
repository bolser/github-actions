import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import type { ActionInputs } from './read-inputs.js';
import { writeCommitJsonFile } from './write-commit-json-file.js';

interface runParams {
  inputs: ActionInputs;
}

const run = ({
  inputs,
}: runParams): Promise<{ commit: string; builtAt: string }> =>
  writeCommitJsonFile({
    directory: inputs.path,
    commit:
      inputs.commit ??
      execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    builtAt: new Date().toISOString(),
    makeDirectory: async ({ path }) => {
      await mkdir(path, { recursive: true });
    },
    writeFile: ({ path, content }) => writeFile(path, content),
  });

export { run };

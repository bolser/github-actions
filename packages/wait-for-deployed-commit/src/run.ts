import { setTimeout } from 'node:timers/promises';
import {
  createFetchText,
  waitForCommit,
  type WaitResult,
} from '@bolser/commit-json';
import type { ActionInputs } from './read-inputs.js';

interface runParams {
  inputs: ActionInputs;
}

const run = ({ inputs }: runParams): Promise<WaitResult> =>
  waitForCommit({
    ...inputs,
    fetchText: createFetchText({ timeoutMs: 10_000 }),
    now: Date.now,
    sleep: async ({ ms }) => {
      await setTimeout(ms);
    },
    nonce: () => String(Date.now()),
  });

export { run };

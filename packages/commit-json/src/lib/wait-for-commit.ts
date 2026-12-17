import { cacheBustedUrl } from './cache-busted-url.js';
import { parseCommitJson } from './parse-commit-json.js';
import type { DeployedCommit, FetchText } from './types.js';

type WaitResult =
  ({ ok: true } & DeployedCommit) | { ok: false; reason: string };

interface waitForCommitParams {
  url: string;
  expectedCommit: string;
  previousBuiltAt?: string;
  timeoutMs: number;
  intervalMs: number;
  fetchText: FetchText;
  now: () => number;
  sleep: ({ ms }: { ms: number }) => Promise<void>;
  nonce: () => string;
}

interface LastSeen {
  status: number | undefined;
  commit: string | undefined;
  builtAt: string | undefined;
  body: string | undefined;
}

const BODY_LIMIT = 500;

const short = ({ commit }: { commit: string }): string => commit.slice(0, 7);

const describeLast = ({ last }: { last: LastSeen }): string => {
  const commit = last.commit ? short({ commit: last.commit }) : 'none';
  const body =
    last.body === undefined ? 'none' : last.body.slice(0, BODY_LIMIT);

  return `HTTP ${last.status ?? 'none'}, commit ${commit}, builtAt ${last.builtAt ?? 'none'}. Body: ${body}`;
};

const waitForCommit = async ({
  url,
  expectedCommit,
  previousBuiltAt,
  timeoutMs,
  intervalMs,
  fetchText,
  now,
  sleep,
  nonce,
}: waitForCommitParams): Promise<WaitResult> => {
  const deadline = now() + timeoutMs;
  const last: LastSeen = {
    status: undefined,
    commit: undefined,
    builtAt: undefined,
    body: undefined,
  };

  for (;;) {
    try {
      const response = await fetchText({
        url: cacheBustedUrl({ url, nonce: nonce() }),
      });
      Object.assign(last, {
        status: response.status,
        body: response.body,
        commit: undefined,
        builtAt: undefined,
      });
      const parsed = parseCommitJson({ body: response.body });
      if (response.status === 200 && parsed.ok) {
        Object.assign(last, { commit: parsed.commit, builtAt: parsed.builtAt });
        const commitMatches = expectedCommit.startsWith(parsed.commit);
        const builtAtMatches =
          previousBuiltAt === undefined ||
          (parsed.builtAt !== undefined && parsed.builtAt !== previousBuiltAt);
        if (commitMatches && builtAtMatches) {
          return { ok: true, commit: parsed.commit, builtAt: parsed.builtAt };
        }
      }
    } catch {
      Object.assign(last, {
        status: undefined,
        commit: undefined,
        builtAt: undefined,
        body: undefined,
      });
    }

    if (now() + intervalMs > deadline) break;
    await sleep({ ms: intervalMs });
  }

  const condition =
    previousBuiltAt === undefined
      ? ''
      : ` (builtAt to change from ${previousBuiltAt})`;

  return {
    ok: false,
    reason: `Timed out after ${timeoutMs / 1000}s waiting for ${url} to serve ${short({ commit: expectedCommit })}${condition}. Last: ${describeLast({ last })}`,
  };
};

export { waitForCommit, type WaitResult };

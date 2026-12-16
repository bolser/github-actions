import type { GateResult, SmokeTarget } from './types.js';

interface PageResponse {
  status: number;
  body: string;
}

type FetchPage = (params: { url: string }) => Promise<PageResponse>;

interface smokeCheckParams {
  targets: SmokeTarget[];
  fetchPage: FetchPage;
  attempts: number;
  waitMs: number;
}

interface checkTargetParams {
  target: SmokeTarget;
  fetchPage: FetchPage;
  attempts: number;
  waitMs: number;
}

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const checkTarget = async ({
  target,
  fetchPage,
  attempts,
  waitMs,
}: checkTargetParams): Promise<GateResult> => {
  let result: GateResult = {
    pass: false,
    reason: `${target.url} was not checked.`,
  };

  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) await pause(waitMs);

    try {
      const { status, body } = await fetchPage({ url: target.url });

      if (status !== 200) {
        result = { pass: false, reason: `${target.url} returned ${status}.` };
        continue;
      }

      if (!body.includes(target.text)) {
        result = {
          pass: false,
          reason: `${target.url} returned 200 but did not contain "${target.text}".`,
        };
        continue;
      }

      return { pass: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = {
        pass: false,
        reason: `${target.url} could not be fetched: ${message}.`,
      };
    }
  }

  return result;
};

const smokeCheck = async ({
  targets,
  fetchPage,
  attempts,
  waitMs,
}: smokeCheckParams): Promise<GateResult> => {
  for (const target of targets) {
    const result = await checkTarget({ target, fetchPage, attempts, waitMs });

    if (!result.pass) return result;
  }

  return { pass: true };
};

export { smokeCheck, type FetchPage, type PageResponse };

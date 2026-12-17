import type { FetchText } from './types.js';

interface createFetchTextParams {
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

const createFetchText =
  ({ timeoutMs, fetchImpl = fetch }: createFetchTextParams): FetchText =>
  async ({ url }) => {
    const response = await fetchImpl(url, {
      headers: { 'Cache-Control': 'no-cache' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });

    return { status: response.status, body: await response.text() };
  };

export { createFetchText };

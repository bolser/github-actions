import { cacheBustedUrl } from './cache-busted-url.js';
import { parseCommitJson } from './parse-commit-json.js';
import type { DeployedCommit, FetchText } from './types.js';

interface readDeployedCommitParams {
  url: string;
  fetchText: FetchText;
  nonce: () => string;
}

const readDeployedCommit = async ({
  url,
  fetchText,
  nonce,
}: readDeployedCommitParams): Promise<DeployedCommit> => {
  let response: Awaited<ReturnType<FetchText>>;
  try {
    response = await fetchText({
      url: cacheBustedUrl({ url, nonce: nonce() }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not read ${url}: ${message}`, { cause: error });
  }

  if (response.status === 404) {
    throw new Error(
      `${url} returned 404: the environment has never been deployed.`,
    );
  }
  if (response.status !== 200) {
    throw new Error(`${url} returned ${response.status}.`);
  }

  const parsed = parseCommitJson({ body: response.body });
  if (!parsed.ok) throw new Error(`${url} ${parsed.reason}.`);

  return { commit: parsed.commit, builtAt: parsed.builtAt };
};

export { readDeployedCommit };

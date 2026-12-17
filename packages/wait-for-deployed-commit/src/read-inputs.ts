interface ActionInputs {
  url: string;
  expectedCommit: string;
  previousBuiltAt: string | undefined;
  timeoutMs: number;
  intervalMs: number;
}

interface readInputsParams {
  get: (name: string) => string;
}

const FULL_SHA = /^[0-9a-f]{40}$/;

const readInputs = ({ get }: readInputsParams): ActionInputs => {
  const seconds = (name: string, fallback: string): number => {
    const value = get(name).trim() || fallback;
    if (!/^\d+$/.test(value) || Number(value) === 0) {
      throw new Error(`${name} must be a positive whole number.`);
    }
    return Number(value) * 1000;
  };

  const url = get('url').trim();
  if (!url) throw new Error('url is required.');
  if (!/^https?:\/\//.test(url)) throw new Error('url must be an http(s) URL.');

  const expectedCommit =
    get('expected-commit').trim() || get('github-sha').trim();
  if (!expectedCommit) throw new Error('expected-commit is required.');
  if (!FULL_SHA.test(expectedCommit)) {
    throw new Error('expected-commit must be a full 40-character SHA.');
  }

  return {
    url,
    expectedCommit,
    previousBuiltAt: get('previous-built-at').trim() || undefined,
    timeoutMs: seconds('timeout-seconds', '300'),
    intervalMs: seconds('interval-seconds', '10'),
  };
};

export { readInputs, type ActionInputs };

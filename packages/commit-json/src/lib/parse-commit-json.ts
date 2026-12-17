import type { ParsedCommitJson } from './types.js';

const SHA = /^[0-9a-f]{7,40}$/;

interface parseCommitJsonParams {
  body: string;
}

const readBuiltAt = ({ value }: { value: unknown }): string | undefined =>
  typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? value
    : undefined;

const parseCommitJson = ({ body }: parseCommitJsonParams): ParsedCommitJson => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, reason: 'is not JSON' };
  }

  const fields =
    typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  const { commit } = fields;
  if (typeof commit !== 'string' || !SHA.test(commit)) {
    return { ok: false, reason: 'has no valid commit' };
  }

  return {
    ok: true,
    commit,
    builtAt: readBuiltAt({ value: fields['builtAt'] }),
  };
};

export { parseCommitJson };

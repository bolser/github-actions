import type { SmokeCheckFile, SmokeTarget } from './types.js';

interface parseSmokeCheckFileParams {
  json: string;
}

const isTarget = (value: unknown): value is SmokeTarget => {
  const target = value as Partial<SmokeTarget> | null;

  return (
    typeof target?.url === 'string' &&
    target.url !== '' &&
    typeof target.text === 'string' &&
    target.text !== ''
  );
};

const isNonEmptyList = (value: unknown): value is unknown[] =>
  Array.isArray(value) && value.length > 0;

const parseSmokeCheckFile = ({
  json,
}: parseSmokeCheckFileParams): SmokeCheckFile => {
  const parsed = JSON.parse(json) as Partial<
    Record<keyof SmokeCheckFile, unknown>
  >;

  if (!isNonEmptyList(parsed.staging) || !isNonEmptyList(parsed.production)) {
    throw new Error(
      'Smoke-check file needs at least one staging and one production URL.',
    );
  }

  if (![...parsed.staging, ...parsed.production].every(isTarget)) {
    throw new Error('Every smoke-check target needs a url and a text.');
  }

  return {
    staging: parsed.staging as SmokeTarget[],
    production: parsed.production as SmokeTarget[],
  };
};

export { parseSmokeCheckFile };

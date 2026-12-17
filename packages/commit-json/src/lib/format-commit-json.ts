const FULL_SHA = /^[0-9a-f]{40}$/;

interface formatCommitJsonParams {
  commit: string;
  builtAt: string;
}

const formatCommitJson = ({
  commit,
  builtAt,
}: formatCommitJsonParams): string => {
  if (!FULL_SHA.test(commit)) {
    throw new Error(`commit must be a 40-character SHA, got "${commit}".`);
  }

  return `${JSON.stringify({ commit, builtAt })}\n`;
};

export { formatCommitJson };

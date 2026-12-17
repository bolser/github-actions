type Git = ({ args }: { args: string[] }) => Promise<string>;

interface checkoutCommitParams {
  commit: string;
  git: Git;
}

const FULL_SHA = /^[0-9a-f]{40}$/;

const fetchCommit = async ({
  commit,
  git,
}: checkoutCommitParams): Promise<void> => {
  if (FULL_SHA.test(commit)) {
    await git({ args: ['fetch', '--no-tags', '--depth=1', 'origin', commit] });
    return;
  }

  const shallow = await git({ args: ['rev-parse', '--is-shallow-repository'] });
  await git({
    args:
      shallow.trim() === 'true'
        ? ['fetch', '--no-tags', '--unshallow', 'origin']
        : ['fetch', '--no-tags', 'origin'],
  });
};

const checkoutCommit = async ({
  commit,
  git,
}: checkoutCommitParams): Promise<void> => {
  await fetchCommit({ commit, git });
  await git({ args: ['checkout', '--detach', commit] });
};

export { checkoutCommit, type Git };

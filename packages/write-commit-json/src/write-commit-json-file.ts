import { join } from 'node:path';
import { formatCommitJson } from '@bolser/commit-json';

interface writeCommitJsonFileParams {
  directory: string;
  commit: string;
  builtAt: string;
  makeDirectory: ({ path }: { path: string }) => Promise<void>;
  writeFile: ({
    path,
    content,
  }: {
    path: string;
    content: string;
  }) => Promise<void>;
}

const writeCommitJsonFile = async ({
  directory,
  commit,
  builtAt,
  makeDirectory,
  writeFile,
}: writeCommitJsonFileParams): Promise<{ commit: string; builtAt: string }> => {
  const content = formatCommitJson({ commit, builtAt });

  await makeDirectory({ path: directory });
  await writeFile({ path: join(directory, 'commit.json'), content });

  return { commit, builtAt };
};

export { writeCommitJsonFile };

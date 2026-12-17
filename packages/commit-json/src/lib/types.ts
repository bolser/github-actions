type ParsedCommitJson =
  | { ok: true; commit: string; builtAt: string | undefined }
  | { ok: false; reason: string };

type FetchText = ({ url }: { url: string }) => Promise<{
  status: number;
  body: string;
}>;

interface DeployedCommit {
  commit: string;
  builtAt: string | undefined;
}

export type { DeployedCommit, FetchText, ParsedCommitJson };

import { checkDependencyOnlyRange } from './check-dependency-only-range.js';
import { checkDevelopGreen } from './check-develop-green.js';
import { checkNoDeployActive } from './check-no-deploy-active.js';
import { checkStagingFree } from './check-staging-free.js';
import {
  formatDryRunSummary,
  formatFailedAlert,
  formatReleasedAlert,
  formatSkipSummary,
  type Stage,
} from './format-messages.js';
import { parseSmokeCheckFile } from './parse-smoke-check-file.js';
import type {
  ReleaseConfig,
  ReleaseOutcome,
  ReleasePorts,
  Tag,
} from './ports.js';
import { smokeCheck } from './smoke-check.js';
import type {
  GateResult,
  RangeCommit,
  SmokeCheckFile,
  SmokeTarget,
} from './types.js';

const DEPLOY_TIMEOUT_MS = 60 * 60 * 1000;
const SMOKE_ATTEMPTS = 5;
const SMOKE_WAIT_MS = 30_000;

interface runReleaseParams {
  ports: ReleasePorts;
  config: ReleaseConfig;
  smokeWaitMs?: number;
}

interface releaseStageParams {
  ports: ReleasePorts;
  tag: Tag;
  workflow: string;
  headSha: string;
  targets: SmokeTarget[];
  smokeWaitMs: number;
  onTagMoved: () => void;
}

interface Candidate {
  headSha: string;
  stagingSha: string;
  prodSha: string;
  commits: RangeCommit[];
  smokeTargets: SmokeCheckFile;
}

class StageFailure extends Error {}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const releaseStage = async ({
  ports,
  tag,
  workflow,
  headSha,
  targets,
  smokeWaitMs,
  onTagMoved,
}: releaseStageParams): Promise<void> => {
  try {
    await ports.moveTag({ tag, sha: headSha });
  } catch (error) {
    throw new StageFailure(
      `The ${tag} tag was not moved: ${errorMessage(error)}`,
    );
  }
  onTagMoved();

  let dispatched: { runId: number; htmlUrl: string };
  try {
    dispatched = await ports.dispatchWorkflow({ workflow, ref: tag });
  } catch (error) {
    throw new StageFailure(
      `The ${tag} tag moved to ${headSha.slice(0, 7)} but ${workflow} was not started: ${errorMessage(error)}`,
    );
  }

  let run;
  try {
    run = await ports.waitForRun({
      workflow,
      runId: dispatched.runId,
      timeoutMs: DEPLOY_TIMEOUT_MS,
    });
  } catch (error) {
    throw new StageFailure(
      `${workflow} did not finish: ${errorMessage(error)} ${dispatched.htmlUrl}`,
    );
  }

  if (run.conclusion !== 'success') {
    throw new StageFailure(
      `${workflow} ended ${run.conclusion}: ${run.htmlUrl}`,
    );
  }

  const smoke = await smokeCheck({
    targets,
    fetchPage: ports.fetchPage,
    attempts: SMOKE_ATTEMPTS,
    waitMs: smokeWaitMs,
  });

  if (!smoke.pass) throw new StageFailure(smoke.reason);
};

const runRelease = async ({
  ports,
  config,
  smokeWaitMs = SMOKE_WAIT_MS,
}: runReleaseParams): Promise<ReleaseOutcome> => {
  const skip = async ({
    reason,
  }: {
    reason: string;
  }): Promise<ReleaseOutcome> => {
    await ports.writeSummary({ text: formatSkipSummary({ reason }) });
    return { kind: 'skipped', reason };
  };

  const fail = async ({
    stage,
    reason,
    tagMoved,
  }: {
    stage: Stage;
    reason: string;
    tagMoved: boolean;
  }): Promise<ReleaseOutcome> => {
    const text = formatFailedAlert({
      repo: config.repo,
      stage,
      reason,
      runUrl: config.runUrl,
      tagMoved,
    });
    await ports.writeSummary({ text });
    await ports.postAlert({ text });
    return { kind: 'failed', stage, reason };
  };

  let candidate: Candidate;
  try {
    const headSha = await ports.headOfBranch({ branch: config.mainBranch });
    const stagingSha = await ports.tagSha({ tag: 'staging' });
    const prodSha = await ports.tagSha({ tag: 'prod' });
    const range = await ports.commitsBetween({ base: prodSha, head: headSha });

    const gates: (() => Promise<GateResult>)[] = [
      async () => checkDependencyOnlyRange(range),
      async () => checkStagingFree({ stagingSha, prodSha }),
      async () =>
        checkDevelopGreen({
          run: await ports.latestRun({
            workflow: config.developWorkflow,
            headSha,
          }),
          headSha,
        }),
      async () =>
        checkNoDeployActive({
          runs: await ports.activeRuns({
            workflows: [config.stagingWorkflow, config.productionWorkflow],
          }),
        }),
    ];

    for (const gate of gates) {
      const result = await gate();
      if (!result.pass) return skip({ reason: result.reason });
    }

    let smokeTargets: SmokeCheckFile;
    try {
      smokeTargets = parseSmokeCheckFile({
        json: await ports.readFile({
          path: config.smokeCheckPath,
          ref: headSha,
        }),
      });
    } catch (error) {
      throw new Error(`${config.smokeCheckPath}: ${errorMessage(error)}`, {
        cause: error,
      });
    }

    candidate = {
      headSha,
      stagingSha,
      prodSha,
      commits: range.commits,
      smokeTargets,
    };
  } catch (error) {
    return fail({
      stage: 'checks',
      reason: errorMessage(error),
      tagMoved: false,
    });
  }

  const { headSha, stagingSha, prodSha, commits, smokeTargets } = candidate;

  if (config.dryRun) {
    await ports.writeSummary({
      text: formatDryRunSummary({ repo: config.repo, commits }),
    });
    return { kind: 'would-release', commits };
  }

  let stagingTagMoved = false;
  try {
    const unmoved =
      (await ports.tagSha({ tag: 'staging' })) === stagingSha &&
      (await ports.tagSha({ tag: 'prod' })) === prodSha;
    if (!unmoved) throw new StageFailure('A tag moved during the run.');

    await releaseStage({
      ports,
      tag: 'staging',
      workflow: config.stagingWorkflow,
      headSha,
      targets: smokeTargets.staging,
      smokeWaitMs,
      onTagMoved: () => {
        stagingTagMoved = true;
      },
    });
  } catch (error) {
    return fail({
      stage: 'staging',
      reason: errorMessage(error),
      tagMoved: stagingTagMoved,
    });
  }

  let prodTagMoved = false;
  try {
    if ((await ports.tagSha({ tag: 'prod' })) !== prodSha) {
      throw new StageFailure('A tag moved during the run.');
    }

    await releaseStage({
      ports,
      tag: 'prod',
      workflow: config.productionWorkflow,
      headSha,
      targets: smokeTargets.production,
      smokeWaitMs,
      onTagMoved: () => {
        prodTagMoved = true;
      },
    });
  } catch (error) {
    return fail({
      stage: 'production',
      reason: errorMessage(error),
      tagMoved: prodTagMoved,
    });
  }

  const text = formatReleasedAlert({ repo: config.repo, commits });
  await ports.writeSummary({ text });
  await ports.postAlert({ text });

  return { kind: 'released', commits };
};

export { runRelease };

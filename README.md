# Bolser GitHub Actions

Shared GitHub Actions for Bolser repos. Jira: BD. Node is pinned in `.nvmrc`.

| Package                              | What it is                                       |
| ------------------------------------ | ------------------------------------------------ |
| `packages/dependency-release`        | The release logic: gates, smoke check, messages. |
| `packages/dependency-release-action` | The GitHub Action and CLI that wrap it.          |

## Dependency release

Releases waiting Dependabot updates from `main` through staging to production once a week, with nobody doing
it, and without ever releasing ticket work or disturbing work under review on staging.

Each run:

1. Records the head of `main` as the candidate. Later merges don't change what ships.
2. Checks every commit between `prod` and the candidate is authored by `dependabot[bot]` with a `DEPS:` message.
   Otherwise it skips: ticket work is waiting, and the dependencies ship with that release.
3. Checks the `staging` and `prod` tags point at the same commit. Otherwise someone's work is on staging, so it
   skips.
4. Checks the develop deploy for the candidate succeeded, and that no staging or production deploy is running.
5. Moves the `staging` tag, dispatches the staging deploy on that tag and waits for it.
6. Smoke checks staging. A failure stops here: production is untouched.
7. Moves the `prod` tag, dispatches the production deploy, waits for it, and smoke checks production.
8. Posts to the alerts channel on a release or a failure. Skips appear only in the run summary.

Nothing rolls back automatically. Undo a release the usual way, by re-tagging the last good commit.

### Inputs

| Input                 | Default                    | Notes                                                 |
| --------------------- | -------------------------- | ----------------------------------------------------- |
| `slack-webhook-url`   | none (required)            | The project's alerts channel webhook                  |
| `github-token`        | `${{ github.token }}`      | Needs `contents: write` and `actions: write`          |
| `smoke-check-file`    | `.github/smoke-check.json` | Read at the release commit                            |
| `main-branch`         | `main`                     |                                                       |
| `develop-workflow`    | `deploy-develop.yml`       |                                                       |
| `staging-workflow`    | `deploy-staging.yml`       | Needs a `workflow_dispatch` trigger                   |
| `production-workflow` | `deploy-prod.yml`          | Needs a `workflow_dispatch` trigger                   |
| `dry-run`             | `'false'`                  | `'true'` runs every check and reports what would ship |

### In a consuming repo

`.github/workflows/dependency-release.yml`:

```yaml
name: Dependency release

on:
  schedule:
    - cron: '30 9 * * 3'
  workflow_dispatch:
    inputs:
      dry-run:
        type: boolean
        default: true

permissions:
  contents: write
  actions: write

concurrency:
  group: dependency-release
  cancel-in-progress: false

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: bolser/github-actions/packages/dependency-release-action@v1
        with:
          slack-webhook-url: ${{ secrets.SLACK_WEBHOOK_URL }}
          dry-run: ${{ inputs.dry-run || false }}
```

The release has its own concurrency group. Sharing the deploy workflows' group would deadlock, because the
release waits on the deploys it dispatches.

### Smoke-check file

```json
{
  "staging": [{ "url": "https://staging.example.org/", "text": "Welcome" }],
  "production": [{ "url": "https://example.org/", "text": "Welcome" }]
}
```

Each URL must return 200 and contain its text. List the home page and one of each main page template. On a
backend repo, include at least one URL that reads from the database. A missing or invalid file fails the run
with an alert.

### From the command line

```sh
npx nx build dependency-release-action
GITHUB_TOKEN=$(gh auth token) SLACK_WEBHOOK_URL=https://example.invalid \
  node packages/dependency-release-action/dist/cli.js --repo owner/name --dry-run
```

## Working in this repo

```sh
npx nx run-many -t test lint typecheck build
```

Coverage must stay at 80% or above in both packages. The entry points (`action.ts`, `cli.ts`, `run.ts`) and the
test fake are excluded: they are wiring, proven by running the built bundle.

## Releasing

Dependabot's minor and patch updates merge to `main` automatically once CI passes. Nothing reaches consumers
until someone releases, because they run `v1`.

To release, run:

```sh
npm run release
```

It first runs a dry run against TLG frontend with your `gh` login (`nx run dependency-release-action:dry-run`).
The unit tests fake GitHub, so the dry run is what proves `@octokit/request` and `@actions/core` still work
against the real API. If it passes, it starts the **Release** workflow, which runs every check, builds, commits
`dist` if it changed and moves the `v1` tag to it (`nx run dependency-release-action:publish`). Consumers pick
up the change on their next run.

Starting the workflow from the Actions tab skips the dry run, so use `npm run release`.

## If this repo goes private

Actions in a private repo can only be used by repos in the same org, and client repos live in other orgs. The
fallback is to publish the library as a private package on GitHub Packages, and have each consumer run it with
`npx`, authenticated by a read-only packages token in that repo's secrets.

---
name: authoring-ci-workflows
description: >
  Use when adding or editing a GitHub Actions workflow, composite action, or
  reusable workflow under `.github/`: new CI jobs, triggers, matrices,
  checkout tuning, action pinning, concurrency groups, `timeout-minutes`,
  `paths` filters, caching, or runner choice.
  Covers this fork's workflow conventions: GitHub-hosted runners only, a
  small public action set, no publish on a pull request, and the two retained
  workflows (`docker-image-publish.yml`, `sync-upstream.yml`) that upstream
  sync must never replace.
  Points to the linters (`hogli lint:workflows`, actionlint) that enforce the
  mechanical rules.
  Not for debugging red CI (use debugging-ci-failures) or wiring a new secret
  end to end (use managing-github-actions-secrets).
---

# Authoring CI workflows

This fork runs only two workflows: `.github/workflows/docker-image-publish.yml` (build and push the Hoggium image) and `.github/workflows/sync-upstream.yml` (stage a reviewed upstream snapshot). Pull request checks are ordinary GitHub-hosted jobs.

## Runners and actions

- Use `ubuntu-24.04`. `WF011` rejects `ubuntu-latest`, `macos-latest`, `windows-latest` and their aliases in `runs-on` and in `strategy.matrix`; bump an image in its own change.
- Pin every action to a full commit SHA with the version in a trailing comment. No self-hosted, Depot, or other vendor-runner labels: only GitHub-hosted labels are valid in `runs-on`.
- Do not add job-level telemetry, merge-queue, or release-feed integrations. Keep the workflow runnable by a public fork with no organization secrets beyond the repository's own.

## Mechanics

- Set `timeout-minutes` on every job. A hung job otherwise holds a runner until the default limit.
- Use `concurrency` keyed on the workflow and the ref, with `cancel-in-progress` only for disposable pull-request runs. Never cancel a publish in flight.
- Use `paths` filters where a job cannot be affected by most changes, and keep a workflow-level filter for the whole file.
- Prefer `actions/checkout` with `lfs: true` and `submodules: recursive` for builds that consume the pinned toolchain submodule, as `docker-image-publish.yml` does.
- Validate workflow syntax and static Compose renders before pushing. `actionlint .github/workflows/*.yml` checks syntax; `hogli lint:workflows` enforces the repository conventions.

## Publishing

- **A pull request never publishes a package, image, or release.** Publish only from a `push` to `main`, a release tag, or a `workflow_dispatch` on `main`. A pull request run only builds and validates.
- `docker-image-publish.yml` is the reference shape: it builds from Compose sources, tags on the push, and never runs on a fork PR.

## Upstream sync

- `sync-upstream.yml` is manual (`workflow_dispatch`) and stages a review branch; it never auto-merges. Do not add a schedule.
- `bin/sync-upstream` protects `.github/workflows`, `.github/actions`, `.depot`, `.husky`, `.gitmodules`, Dependabot configuration and `tools/workflow-plan` from upstream changes. Keep that list in sync when the fork gains automation upstream would otherwise overwrite.

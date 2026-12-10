---
name: debugging-ci-failures
description: >
  Debugs failing GitHub Actions CI runs for Hoggium PRs, commits, and
  branches, and answers CI-health questions ("is CI red?", "what failed?").
  Use when the user asks why CI is red, asks for the current status, or
  mentions a failing check, GitHub Actions run, workflow, job, shard, flaky
  test, lint failure, typecheck failure, snapshot diff, migration check, or
  generated types drift. Uses read-only `gh` inspection, failure
  classification, the smallest local reproduction, and safe reporting without
  rerunning CI or posting to GitHub.
---

# Debugging CI failures

Find the first meaningful failure, classify it, reproduce the smallest useful case locally when appropriate, and report the result. Avoid public-visible or irreversible actions unless the user explicitly asks.

## Inspect a run

```sh
gh run list --branch <branch> --limit 20
gh run view <run-id> --log-failed
gh pr checks <number>
```

`gh` is authoritative for one run's state and attribution. Read the first failing step's log before forming a hypothesis; a later failure is often a cascade.

## Classify

- **Lint, typecheck, snapshot, migration, generated-types drift** — reproduce locally with the same command the job ran (`hogli lint`, `pnpm --filter=@hoggium/frontend typescript:check`, the migration check), not by rerunning CI.
- **Test failure** — run the single test locally first: `hogli test path/to/test.py::TestClass::test_method`. Only a failure that reproduces locally is a code failure; one that passes is environmental and belongs to `/fixing-flaky-tests`.
- **Workflow or infrastructure failure** — check whether the job exists in the workflow on the branch, whether a required secret is absent on a fork, and whether the action is pinned. Do not change a workflow merely to make one branch pass.

## Rerun policy

Do not rerun CI to confirm a hypothesis. Rerun only when the failure is demonstrably environmental (runner loss, network error, cancelled duplicate), and say why in the report.

## Report

State the failing job, the first actionable line of its log, the classification, the local reproduction result, and the fix or next step. Never paste credentials, tokens, or customer data from logs.

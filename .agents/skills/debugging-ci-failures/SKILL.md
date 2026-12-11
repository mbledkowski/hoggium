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

## Rule out a platform outage first

A GitHub incident turns every other signal into a symptom, and GitHub Actions has incidents often enough that this check comes before any log reading.
Run it when failures are broad, such as several workflows failing at once or jobs dying before `Checkout`.
Run it also when a runner shut down or lost its connection, because a single failed job can be the first sign of an outage.

The status page publishes its incidents as JSON. Set `since` to the failing run's creation time, so the output keeps every incident that was open during or after the run:

```bash
curl -fsS -m 10 "https://www.githubstatus.com/api/v2/incidents.json" |
  jq --arg since "<failing-run-created-at>" '[.incidents[] | select(.resolved_at == null or .resolved_at >= $since) | {name, created_at, resolved_at, components: [.components[]?.name], shortlink}]'
```

- GitHub posts an incident after its impact starts, so an incident created up to about an hour after the run can still explain it.
- An incident explains the failure when one of its components matches it, such as `Actions` for a runner that shut down.
- A failed fetch leaves the status unknown. Say that in the report instead of ruling out an outage.

Report an outage with its component, its `shortlink` or the status page, and when it opened relative to the run.
A re-run during an open incident usually fails the same way, so recommend one only after the incident resolves.

## Classify

- **Lint, typecheck, snapshot, migration, generated-types drift** — reproduce locally with the same command the job ran (`hogli lint`, `pnpm --filter=@hoggium/frontend typescript:check`, the migration check), not by rerunning CI.
- **Test failure** — run the single test locally first: `hogli test path/to/test.py::TestClass::test_method`. Only a failure that reproduces locally is a code failure; one that passes is environmental and belongs to `/fixing-flaky-tests`.
- **Workflow or infrastructure failure** — check whether the job exists in the workflow on the branch, whether a required secret is absent on a fork, and whether the action is pinned. Do not change a workflow merely to make one branch pass.

## Rerun policy

Do not rerun CI to confirm a hypothesis. Rerun only when the failure is demonstrably environmental (runner loss, network error, cancelled duplicate), and say why in the report.

## Report

State the failing job, the first actionable line of its log, the classification, the local reproduction result, and the fix or next step. Never paste credentials, tokens, or customer data from logs.

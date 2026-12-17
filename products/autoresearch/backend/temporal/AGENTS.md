# Temporal workflows

Scheduled orchestration bound to `AUTORESEARCH_TASK_QUEUE` (default `self-driving-task-queue`) via `../facade/temporal.py`, which imports `WORKFLOWS` and `ACTIVITIES` from `__init__.py`.

Activities call the same domain functions as the API and management commands (`../inference/scoring.py`, `../evaluation/online_validation.py`, `../training/runner.py`). Keep domain logic in those packages so scheduled runs never drift from local CLI runs; only sweep discovery, concurrency, and kickoff gating belong here.

## Workflows and schedules (`workflows.py`, `schedule.py`)

```text
daily schedule (02:00 UTC) -> AutoresearchCoordinatorWorkflow
  |- activity_mark_daily_sweep (running -> done)
  |- activity_load_active_pipelines
  |- per pipeline (max_concurrency, default 4; one step at a time):
  |    |- AutoresearchInferenceWorkflow -> ../inference/ (champion only, defer_shadows)
  |    |    `- on ChildWorkflowError: activity_fail_lost_inference_runs
  |    |- activity_kickoff_training     -> ../training/
  |    `- AutoresearchValidationWorkflow -> ../evaluation/
  `- after all champions: activity_run_shadow_scoring (same concurrency bound)

catch-up schedule (08:00, 14:00, 20:00 UTC, catch_up=True)
  `- AutoresearchCoordinatorWorkflow (retryable failed scoring runs only; no kickoff/validation)
```

- **Registration is silent if missed:** add every new workflow and activity to `WORKFLOWS` / `ACTIVITIES` in `__init__.py`. Before switching `AUTORESEARCH_TASK_QUEUE`, deploy a worker polling the new queue or runs strand.
- **Concurrency bound (`DEFAULT_COORDINATOR_CONCURRENCY` = 4):** scoring holds feature matrices in worker memory and runs batch ClickHouse queries; unbounded fan-out causes OOMs and ClickHouse overload. A pipeline holds its slot across scoring, kickoff, and validation so validation never overlaps its own scoring.
- **Daily vs catch-up exclusion:** the daily coordinator marks cache key `daily_sweep_key()` as `running` (TTL `COORDINATOR_TIMEOUT`) before discovery and `done` at the end. Catch-up skips discovery while `running` so the two sweeps never exceed one concurrency bound. Overlap policy is `SKIP`, and schedule updates preserve paused state.
- **Catch-up semantics:** selects only due pipelines whose latest scheduled run of the day failed with a retryable kind (`scheduled_run_can_retry()`). Skips pipelines with no run today (daily sweep may still reach them). Uses `ALLOW_DUPLICATE_FAILED_ONLY` so catch-up runs only after the daily child failed/timed out. Retries reuse the prior `RUNNING` row.
- **Lost-run cleanup:** on `ChildWorkflowError` (failed last attempt or timeout, not already-running start rejection), `activity_fail_lost_inference_runs` fails `RUNNING` scheduled runs matching that child's `workflow_run_id` with `failure_kind="other"`, leaving any catch-up row intact. Discovery also runs `fail_stale_inference_runs()` (after `INFERENCE_WORKFLOW_TIMEOUT`) and `fail_stale_training_runs()` across all teams as backstops.
- **Per-workflow rules:**
  - `AutoresearchInferenceWorkflow`: reads the current champion inside the activity so retries pick up mid-scoring promotions.
  - `activity_run_shadow_scoring`: takes only the champion run id, runs with **1 attempt** (retries would duplicate shadow runs), and never fails the champion run or counts as a pipeline error.
  - `AutoresearchValidationWorkflow`: runs every daily sweep (not just scoring days) so matured dates do not wait.
  - `AutoresearchPropertyCleanupWorkflow`: started by the facade (not the coordinator), runs removal then a 1-hour reconcile pass; fails the run via `activity_fail_cleanup_run` if retries exhaust.
- **Discovery rules:** lists due pipelines that missed yesterday first; pauses pipelines whose creator lost team access; skips teams outside the flag rollout; lists `bootstrapping` pipelines awaiting first champion after rollback last with `kickoff_only=True` (runs kickoff only, excluded from catch-up).

## Kickoff wiring (`activity_kickoff_training`)

Training launches from an activity rather than a child workflow because Tasks owns the sandbox workflow; completion returns via the `TaskRun` `post_save` signal (`../training/ingestion.py` wired in `../apps.py`).

1. Before acquiring locks, reaps stale training runs for this pipeline (`fail_stale_training_runs()`) and checks other creators' access/launchability for rank accounting.
2. Under the pipeline row lock: checks `access_refusal()`, max 1 run per UTC day, pipeline eligibility (`running` or `awaiting_first_champion()`), `return_to_search_if_due()`, and `research_schedule()` (see [Training schedule](../../AGENTS.md#training-schedule)). If no research run is due and `find_unscorable_champion()` triggers, launches a rescue run (`RESCUE_ITERATION_BUDGET`, max once per `UNSCORABLE_AFTER_FAILED_DAYS`, ignoring `research_mode`).
3. Inside the pipeline row lock, takes a transaction-scoped advisory lock on the team to enforce `check_training_run_cap()`, `check_training_budget()`, and `kickoff_rank()` slot reservation (no champion -> rescue -> earliest `next_research_at` -> pipeline id). Only pipelines that would actually launch today count toward reserved slots.
4. **Never branch on kickoff results in the coordinator body:** kickoff reasons (including research mode reasons) are data only; branching breaks workflow replay.

## Determinism, replay, and payload discipline

- **Patch every workflow command change:** adding, removing, or reordering activities, child workflows, or timers in `@workflow.defn` breaks in-flight replay. Gate changes behind `workflow.patched("...")`. Adding fields to activity output dataclasses does NOT replace patching (old workers receive new fields during rolling deploys). Activity implementations and input dataclasses are safe to edit.
- **Active patch markers:** `autoresearch-bounded-sweep-2026-10`, `autoresearch-close-lost-runs-2026-10`, `autoresearch-kickoff-only-2026-10`. Do not remove legacy branches while pre-patch workflows may still run.
- **No non-deterministic workflow logic:** never branch workflow commands on feature flags, settings, clocks, or DB reads; compute ordering and eligibility in activities.
- **Payload cap (~2 MiB):** perform all HogQL queries, materialization, scoring, and sklearn work inside a single activity and return only counts or IDs. Passing populations or prediction sets across workflow boundaries triggers `PayloadSizeError` on real teams.

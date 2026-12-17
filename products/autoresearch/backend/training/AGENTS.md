# Training loop

Finds better models via a Tasks sandbox agent (`run_training()` -> `AutoresearchTrainingRun` -> live `AutoresearchIteration` rows -> server-side promotion). Real runs spend LLM budget (~1 USD Sonnet, ~2x on default Opus 5.5); use `stub.py` (`--stub`) for downstream plumbing tests.

## Sandbox launch, security, and brief (`runner.py`, `agent_model.py`)

- **Isolation:** `run_training()` starts an unlisted internal task (`autoresearch.training` profile, no repo, no GitHub integration, `CUSTOM` network with no extra domains, empty MCP connector allowlist). `autoresearch_base` ships ML libraries; the brief forbids `pip install`.
- **Least-privilege scopes:** tokens carry `TRAINING_MCP_SCOPES` only. `internal_run:write` makes minting withhold `task:write` and `inbox:write`, blocking writes to other tasks or inbox. Under `autoresearch-report-notebook`, adds `REPORT_NOTEBOOK_MCP_SCOPES` (create notebook before `complete`, add cells after `complete` once `model_explanation` exists; `report.md` stays required).
- **Iteration cap:** `run_training()` clamps iterations to `max_iterations_per_run`; callers check daily caps under the pipeline row lock.
- **Model and effort (`agent_model.py`):** internal tasks skip user/team preferences, so defaults are explicit (`claude-opus-5-5`, `medium`; adapter derives from model). Reads fall back to defaults for stale models or unsupported efforts; writes (`validate_agent_settings()`) validate strictly against non-flagged Tasks catalogue models via the Tasks facade. Keep harness-specific wording out of the brief.
- **Brief contracts (`build_agent_description()`):**
  - Pre-filter events in a subquery before joining (ClickHouse hashes the right join side).
  - Read person columns via `raw_persons` filtered by `id IN (SELECT person_id FROM {anchors})`, never `LEFT JOIN persons` (`feature_sql_hints()` warns on `materialize-features`).
  - States UTC-midnight cutoff (`ScoringWindow`), `MAX_ARTIFACT_BYTES`, and `INTERACTIVE_QUERY_TIME_LIMIT_S`. Cost is advice only except on rescue runs (prefer a cheap scorable model over higher holdout AUC).
  - Step 0 wraps `realized_context.py` as untrusted data and presents realized AUC as direction only (tuning to recent realized dates leaks holdout).

## Finalization, reaping, and stop (`ingestion.py`, `stale.py`, `stop.py`)

- **Signal safety net (`ingestion.py`):** `handle_task_run_completed()` runs synchronously on `TaskRun` `post_save` (`../apps.py`). Finalizes via `complete_training_run()` if iterations exist, else fails the run (`"Agent recorded no iterations before the run ended."`). Ownership requires the run's server-stamped `task_run_id` to match the `TaskRun`, not only `TaskRun.state`.
- **Stale reaper (`stale.py`):** `fail_stale_training_runs()` reaps `pending`/`running` runs with `task_run_id` older than `STALE_TRAINING_RUN_AFTER` (2x `MAX_SANDBOX_TTL_SECONDS`). Terminal `TaskRun` routes to `handle_task_run_completed()`; live/missing fails under row lock + best-effort cancel. Never reaps external (`open_training_run()`) or stub runs.
- **Manual stop (`stop.py`):** fails under row lock (`_fail_if_open()`) then best-effort cancels `TaskRun`. `ingestion.py` skips non-`RUNNING` runs so stopped runs never promote. First-run stop returns pipeline to `draft`; stopped runs still count against the daily cap.
- **Live progress:** `iteration_count` updates only at completion; poll `AutoresearchIteration` rows while running.

## Champion selection and rollback (`promotion.py`)

Route every completion through `complete_training_run()`. Never write `AutoresearchModel` directly from agent output.

- **Lock discipline:** read the bundle and enter `team_scope()` BEFORE opening the DB transaction (signal threads lack request scope; never run object-storage I/O under a row lock).
- **Baseline and margin:** challengers must beat the bar by `CHAMPION_PROMOTION_MARGIN` (0.005 holdout AUC). When `needs_baseline()` is true, iteration 0 refits the incumbent unchanged (`baseline_of_model` = current champion): beating it promotes (`beat_champion`); else baseline promotes as `refreshed` (`champion_promoted: false`, `champion_refreshed: true`, ending explore). Without a baseline, compares against stored `holdout_score`.
- **Margin bypass (`_replacement_reason()`):** cold start, stub incumbent, unscorable champion (repeatable failures on last 2 dates -> `replaced_unscorable`), or legacy part-day anchor model lacking `anchor_alignment: "utc_day"` (`replaced_anchor_change`) allow any candidate regardless of margin.
- **Bundle integrity:** uploaded `features.sql` must match the selected iteration's `feature_sql` (ignoring whitespace) or promotion raises.
- **Non-fatal metadata:** invalid notebook id, overlong `headline`, bad verdict fields, or savepoint-wrapped failures in `compute_research_evidence()` / `apply_verdict()` are truncated, dropped, or logged rather than failing completion.
- **Post-commit fit and rollback:** `fit_champion_model()` fits promoted bundle champions and new shadow-set challengers after commit (read [Inference](../inference/AGENTS.md) for fit/scorability). Champion then runs `check_scorability()`. Failed fit, failed check, or duration `> SCORABILITY_TIME_BUDGET_S` rolls promotion back under pipeline lock (demotes with `not_promoted_reason`, restores incumbent or prior status, sets `champion_promoted: false`; candidate stays out of shadow set since `model_fitted` stays unset). Recipe-only champions skip scorability.

## Evidence, mode, shadow set, and context

- **`evidence.py`:** `compute_research_evidence()` reads backend facts only (`research_runs_since_gain` counts `beat_champion` only); never recomputed on later rollback.
- **`research_mode.py`:** `decide_verdict()` (pure) + `apply_verdict()` (lock + savepoint). `refresh_only` requires `research_runs_since_gain >= 3`; `wait_for_outcomes` requires `first_outcome_due`. Only a person's queued suggestion ends `refresh` (agent suggestions set `source="agent"`). `return_to_search_if_due()` (see [Training schedule](../../AGENTS.md#training-schedule)) also exits `refresh` when `needs_baseline()` is false.
- **`shadow_set.py`:** computed dynamically: champion + newest archived bundle-backed former champion + up to 3 fitted bundle-backed challengers with distinct `recipe_hash`. Challengers younger than `horizon_days + SHADOW_MIN_MATURED_DATES` cannot be displaced; unfitted challengers at completion never enter later. Excludes unscorable models (`archived_reason="unscorable"` or repeatable failures across `UNSCORABLE_AFTER_FAILED_DAYS`, ignoring `other`). No auto-promotion from shadow set yet.
- **`explanation.py`:** `complete` enforces typed `model_explanation` (`top_features` sorted desc); `normalize_model_explanation()` normalizes legacy rows on read.
- **`realized_context.py`:** up to 14 dates/shadow member + up to 5 related team pipelines (same target other horizon, then same population other target; target-relative populations never match across targets; related pipelines show gap/calibration only, never raw AUC).

## Artifacts, validation, and stub (`artifacts.py`, `recipe_validation.py`, `stub.py`)

- **`artifacts.py`:** tenant/pipeline/run-prefixed keys; gate untrusted paths/sizes with `normalize_artifact_path()`, `MAX_OBJECT_KEY_BYTES`, `MAX_ARTIFACT_BYTES` (10 MiB). `read_bundle()` raises `PartialBundle` on partial uploads (never falls back to recipe). Uploads validate non-empty UTF-8 + `validate_feature_sql()` before ack and raise `ObjectStorageError` when storage is disabled. Keep `artifacts.py`, `runner.py`, and `../test_fixtures/bundle/` in sync on bundle layout changes.
- **`recipe_validation.py`:** validate every new agent-writable field. AST checks enforce `{anchors}` in top-level `FROM`, explicit columns with one `distinct_id` = anchors' `person_id`, no `__label`/`__fold`, no wrapper CTE refs, and no wall-clock calls (`now()`, `current_timestamp()`, `CURRENT_DATE` -> leakage). Does NOT prove event scans stay below `cutoff_ts`. `validate_unique_distinct_ids(expected_count=...)` checks materialized rows. `validate_model_class()` is skipped at record time and enforced only in `../inference/scoring.py` and `promotion.py` for recipe-only models.
- **`stub.py`:** update whenever the recipe shape changes.

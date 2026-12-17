# Autoresearch

Agent-driven predictive modeling. Users define a **target event**, **population**, and **horizon**. A Tasks sandbox agent searches feature SQL and models against holdout AUC, then scheduled inference scores the population into `autoresearch_prediction` events.

## Subtree guides

Read the matching guide when working in that subtree:

- [Dataset](backend/dataset/AGENTS.md): populations, T0 anchors, labels, sampling, rolling selection, validation.
- [Training](backend/training/AGENTS.md): sandbox runs, brief contracts, promotion, rollback, research mode, shadow set, artifacts.
- [Inference](backend/inference/AGENTS.md): sandbox/recipe scoring, query budgets, shadow scoring, prior correction, person properties.
- [Evaluation](backend/evaluation/AGENTS.md): online validation of matured predictions, maturity grace, segment thresholds.
- [Temporal](backend/temporal/AGENTS.md): daily and catch-up sweeps, concurrency bounds, kickoff ranking, replay patches.
- [Presentation API](backend/presentation/AGENTS.md): DRF viewsets, action scopes, OpenAPI schemas, agent write surface.
- [Management commands](backend/management/AGENTS.md): local CLI (`--stub`, backfills, demo seeding).
- [Frontend](frontend/AGENTS.md): UI scenes, in-flight state, create-form validation, copy and telemetry.
- [MCP tools](mcp/AGENTS.md): `tools.yaml` 25-tool cap, agent vs user surfaces, `enrich_url` schemas.

## Data model

```text
AutoresearchPipeline -> AutoresearchTrainingRun -> AutoresearchIteration (kept/discarded)
                     -> AutoresearchModel (champion | challenger | archived)
                     -> AutoresearchRun (inference | validation | property_cleanup)
                     -> AutoresearchSuggestion (human or agent hypothesis)
```

- **Two live model shapes:** populated `AutoresearchModel.artifact_prefix` runs a sandbox bundle (`features.sql`, `train.py`, `predict.py`, `model.pkl`); empty `artifact_prefix` runs `model_recipe` in process. Keep both live.
- **Tenant scoping:** every model uses `TeamScopedRootMixin`; reads outside `for_team(team_id)` or `team_scope(team_id)` raise. The five child models inherit `PipelineScopedModel`, whose `save()` overwrites `team` from `pipeline` and rejects cross-pipeline FKs.
- **DB CHECK constraints:** AUC/confidence columns must be `NULL` or in `[0, 1]` (normalize before save). `iteration_budget >= 1`; counters `>= 0`; `trained_on_start <= trained_on_end`. Nothing scheduled reads deprecated `iteration_budget` or `iteration_budget_remaining`.

## Access and limits

- **Access gate:** gated by the `autoresearch` flag (`backend/access.py`). `/train` and kickoff call `access_refusal()` (active org + flagged user). `backend/task_profiles.py` bills no compute, so standard Tasks usage limits do not apply.
- **Per-project limits (`backend/limits.py`)** bind every sandbox run (sweep, UI, API, MCP):
  - `max_training_runs_per_day` (default 3) in a rolling 22-hour window (`TRAINING_RUN_WINDOW`, so daily sweeps do not block the next day).
  - `max_iterations_per_run` (default 10).
  - `max_live_pipelines` (default 3): `bootstrapping`, `running`, `converged`, plus drafts with an open run. Exceeding raises `LivePipelineCapReached` (400); over-limit pipelines keep running.
  - `max_training_spend_usd_per_month` (default 100 USD/UTC month): token + compute spend of `autoresearch`-origin Tasks runs (`origin_run_ids_since`, via `get_task_runs_spend`), so deleting a model never erases spend. Unrecorded cost counts as 0 (`autoresearch_training_spend_unrecorded`). Exceeding raises `TrainingBudgetReached` (429) or kickoff `team_monthly_budget` (blocking rescue runs too). Never stops in-flight runs, scoring, or validation.
  - External runs (`open_training_run()`) skip daily and spend limits.
- **Resolution and overrides:** resolves from `autoresearch-limits` payload (`team_configs` -> `default_team_config` -> code constants), falling back to `autoresearch` (`autoresearch_limits_payload_missing` on cloud if both miss). Keep `autoresearch-limits` 100% on; reads use a synthetic distinct id, so user conditions drop the payload. Projects can lower (never raise past ceiling) monthly spend in `AutoresearchProjectSettings` via `PATCH limits` (`0` pauses training; sandbox requests refused; logged in `backend/activity_logging.py`). `check_training_budget` is the sole enforcement point.

## Training schedule

- **Phases (`backend/training/schedule.py`):** explore runs on scoring days until a run fails to promote or 5 research runs finish, then maintain runs every `research_interval_days`.
- **Failure backoff:** from the 2nd consecutive failed research run, doubles wait up to `FAILED_RUN_BACKOFF_MAX_DAYS` (28). Any completed run resets it; failed rescue runs do not count; never blocks manual runs.
- **Research mode (`backend/training/research_mode.py`):** checked before phases. `search` follows phases; `refresh` runs 1-iteration champion refits on `research_interval_days` (or longer `verdict_next_run_in_days`, max 28d); `waiting_for_outcomes` and `needs_attention` pause scheduled research. Scoring, validation, and rescue ignore mode.
- **Mode ownership:** sweep verdicts apply only with backend evidence; manual/external verdicts are advice only. Person-set `refresh`/`needs_attention` overrides verdicts until a person sets `search` or kickoff auto-returns to `search` (3 validated dates from `waiting_for_outcomes`; queued user suggestion or 90d from `refresh`; 30d from `needs_attention`).
- Runs record `kickoff_reason` and agent model/effort (see [Training](backend/training/AGENTS.md)). Priority slot reservation lives in [Temporal](backend/temporal/AGENTS.md).

## Cross-package invariants

- **Key everything on `person_id`, one row per person.** `feature_sql`, labels, and populations key on `person_id` (aliased `distinct_id` in `feature_sql` for history). Mismatches fail silently with all-zero labels. **Treat uniform scores as an identifier mismatch until proven otherwise.**
- **The agent proposes, the backend disposes.** Champion selection and mode changes happen server-side; agent output is evidence only.
- **Identified users only.** Raw event counts overstate usable training rows on anonymous-heavy data.

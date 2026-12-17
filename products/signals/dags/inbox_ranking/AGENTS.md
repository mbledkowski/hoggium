# Agent notes: inbox_ranking dags

Read `README.md` first for dataset/partition behavior. This file holds change guardrails.

## Extending

- New ranking dag = sibling subpackage (`inbox_ranking/<name>/dag.py`) importing shared plumbing from `common.py`. Do not grow `dataset/` sideways or duplicate S3/partition helpers.
- Heavy vector/report-spine dataset assets take `HEAVY_ASSET_KWARGS` (`MEMORY_HEAVY_OP_TAG`, heavy-step isolation, `peak_rss_metadata()`). Use the tag (not `deps`) to keep heavy steps apart.
- `inbox_report_title_embeddings` is a **leaf**: never add to `inbox_report_model_data` deps or add title column to that join. `deps=[MODEL_DATA_TABLE]` is for memory ordering only.
- `report_embeddings_table` reads rows in `REPORT_EMBEDDINGS_PAGES` hash-bucket pages; never load fleet vectors in one `sync_execute`.
- `inbox_user_report_interactions` is a **leaf** with its own `USER_INTERACTIONS_SCHEMA_VERSION`; keep out of `inbox_report_model_data` deps and never stamp with `FEATURE_SCHEMA_VERSION`. Writes only rows for reports in this region whose team is in `training_consent_team_ids()`.
- `inbox_project_vectors` is a **leaf** with its own `PROJECT_VECTORS_SCHEMA_VERSION`; keep out of model-data deps. `deps=[EMBEDDINGS_TABLE, LABELS_TABLE]` is memory ordering. Takes a report only when vector landed and engagement moment (`UI event` or `first_fixed_at` for `fixed`) happened strictly before `as_of`; never widen to latest snapshot value. Report born on D reads dt=D-1 vectors. Writes every kind of `ALL_PROJECT_VECTOR_KINDS` from `CONTEXT_LABEL_COLUMNS`.
- `inbox_user_vectors` is a **leaf** (`USER_VECTORS_SCHEMA_VERSION`), out of model-data deps, `deps=[PROJECT_VECTORS_TABLE, USER_INTERACTIONS_TABLE]`. Builds through `user_vectors()` with same consent/team-org mapping as pair lane (dt=D rows must equal pair rebuild for report born on D+1). `user_hash` covers kind name, `n_reports`, vector only.
- `inbox_engagement_export` is a **leaf** (`ENGAGEMENT_EXPORT_SCHEMA_VERSION`) read by another region. Writes only to mirror store under `serving_engagement_key`. Columns exactly `ENGAGEMENT_EXPORT_COLUMNS` (report ids + engagement timestamps); rows only for reports with no `SignalReport` in this region (no team ids/counts/text/vectors). Mirror failure logs but does not fail asset. Keep local-share guard before write; on `no_local_reports` or share below `ENGAGEMENT_EXPORT_MIN_LOCAL_SHARE` write nothing and succeed.
- `inbox_mirror_project_vectors` (`mirror/dag.py`) is the only inbox-ranking asset registered on EU (`is_inbox_ranking_mirror_registered()`). Reads report vectors via `report_embeddings_table` and engagement export via `serving_engagement_key`; writes only to this region's object store at `serving_project_vectors_key`. Same `project_vectors()` and consent rule as `inbox_project_vectors`. Missing/too old/unknown-schema export fails (no vectors without engagement). Reader accepts current and previous export schema version. Never read mirror object body.
- `inbox_activity_summary_vectors` is a **leaf** (`ACTIVITY_SUMMARY_VECTORS_SCHEMA_VERSION`), out of model-data deps, never select summary text. Durable copy after source TTL; rerun must keep rows source no longer returns (`merge_activity_summary_vectors`). Training reads vector via `activity_vector_as_of`, never newest.
- `inbox_report_feature_backfill` is opt-in **leaf** (`FEATURE_BACKFILL_SCHEMA_VERSION`), only `inbox_ranking_feature_backfill_job`; never in dataset job/schedule/model-data deps. Never writes `inbox_report_state` or `inbox_report_scored_facts`. Day already written in batch is never rewritten (new `batch_id` for refresh). Values carry provenance+`observed_at`; missing source => null (never 0), `observed_at` never birth day of later-read value.
- Register new jobs/schedules in `posthog/dags/locations/signals.py` (or `signals_ml.py` for torch-dependent dag), keep EU gate (`is_inbox_ranking_registered()`), and cover every imported module in ci-dagster paths filter (`uv run .github/scripts/check-dagster-paths.py`).

## Training/model invariants

- Feature sets live in `products/signals/backend/ranking/features.py` (`FeatureSet` per universe). Embedding sets are serving contract too. Set change => bump that set's `schema_version`. Sweep must compute set at scoring time (no impression-derived features). No module-global feature list.
- `extras_keys` declares side inputs; `buildable` reports per-row availability (builder drops false rows). Missing side-input object leaves key out (skip only sets reading it, do not overwrite partitions). Empty object keeps key and takes ordinary thin-input path. Never collapse missing/empty.
- Embedding sets are `ReportEmbeddingsFeatureSet` parameterized by extras key; read own key only, no fallback. Load one rendering at a time.
- `buildable` and `build_matrix` take `as_of`; side inputs that change over report life must honor it (report vectors are re-embedded, so latest snapshot can postdate moment).
- Examples: one row per report on snapshot of creation day, labeled from snapshot `horizon_days` later. Holdout cut is by report (never row-level split). Moments chosen before features built; budget-limited sets must not build dropped rows. Budgets keep whole newest report-creation days (no positive-keeping sample).
- `feature_vector` (serving) and `feature_frame` (training) must agree row-for-row; change both together.
- Model objects under `inbox_ranking_models/v1/<model_name>/dt=D/` are immutable history; rerun replaces prefix in full. Only `served.json` is written outside partition, only via `write_served_pointer`.
- Three evaluation layers: training metrics, test holdout (drives promotion), online (`inbox_ranking_served_scores` graded by `inbox_ranking_unseen_graded` at horizon). No offline rescoring beside online layer.
- `served_score_rows` keeps earliest scored event per (report, model key); grades per `(model_name, model_version, model_role)`, never pooled. Refuse rerun that reads no event when partition already has rows, or reads fewer families than object holds.
- `model_name` is recipe identity carried on every model object/scored row/grade/event. Family declared in `MODEL_FAMILIES` (`training/families.py`). Per-head XGBoost families retired (`RETIRED_MODEL_NAMES`) but `xgboost` handler stays for rollback. Candidate graded only against served model of same `model_name`.
- Recipe change (features/heads/horizons/learner/settings/`DATASET_VERSION`) needs new `model_name`. Candidate writes `recipe`+`recipe_hash`; asset fails before write when hash differs from newest hashed version of same name at/before partition. Keep daily-varying values (dates, run_id, counts, metrics) out of recipe.
- Missing family metadata/examples/side input for a partition: log and skip (do not fail whole series). But do not rebuild from nothing when side input unavailable: empty candidate would delete existing boosters. Leave partition objects alone.
- Champion compared on candidate holdout via champion train-only fit (`model.holdout.onnx`); keep writing it.
- Serving reads deployment object store only (never dataset bucket). `serving/models/<key>/` holds metadata+model files; `serving/manifest.json` names models scored in one pass. Holdout boosters stay behind. Manifest schema/keys live in `products/signals/backend/ranking/serving_manifest.py`. Validators run at write time; entry cap is `ranking_score` artefact cap.
- Publishing order: copy all model files before writing `manifest.json`; failed copy leaves previous manifest/models serving. Immutable versions not recopied when target metadata already exists. Nothing to publish -> write nothing.
- `report_sources` side input read as-of moment in training (`inbox_signal_embeddings` log) and live in sweep (`backend/report_sources_reader.py`); both use one `source_columns` in `features.py`. Missing read: skip model with `no_report_sources`; served model that reads it fails pass. Never feed all-zero source columns. `SOURCE_PRODUCTS` is part of recipe.
- `HEADS` holds only heads inbox reads (`HeadRanker` in `backend/ranking/inbox_sort.py`); add only with a surface that reads it.
- Experiments (`MODEL_FAMILIES` entry, `experiment=True`) train only in `inbox_ranking_nn_experiments_job` (`nn/experiments.py`), never in serving manifest; `_pin_metadata` refuses their key. Pair-grain families are always experiments trained by `nn/pair_lane.py`.

## Invariants (do not break)

- `dt=` partitions are immutable snapshots with deterministic keys; only mutation is idempotent rerun of same partition (replaces prefix in full). Exception: `inbox_signal_embeddings` is an emission log (partition holds only that day's inserts) and rerun must be additive (union with existing). `inbox_activity_summary_vectors` same log shape; rerun keeps rows source no longer returns.
- Label columns are cumulative from `LABELS_EPOCH`; never bake maturity/rolling window into SQL.
- Every cumulative outcome count ships with first-event timestamp column, declared as pair in `OUTCOME_FIRST_EVENT_COLUMNS` (test enforces). Timestamp must use same predicate as count.
- Every `STATUS_SQL` aggregate reads only latest transition's tenant (`event_team_id = latest_event_team_id`).
- `latest/` must stay monotonic (snapshot-date metadata stamp); backfills must never overwrite it.
- Schema changes: additive nullable columns bump `FEATURE_SCHEMA_VERSION`; breaking changes bump `v1` path segment. Parquet schemas and row assemblers must stay in exact key agreement (`pa.Table.from_pylist` silently drops unknown keys).

## Context and verification

Cross-session design record: `inbox-ranking` skill in Hoggium skills store (`/phs inbox-ranking`).

Verify: `pytest products/signals/dags/inbox_ranking/tests/`, then confirm location resolves (`import posthog.dags.locations.signals` under Django) and run repo-wide mypy.

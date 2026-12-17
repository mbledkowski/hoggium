# Inference

Scores populations on cadence with the champion (and live shadow set) and emits `autoresearch_prediction` events.

**Cardinal rule: never refit a persisted model on the scoring path.** Bundles fit once at training completion (`model.pkl`); scoring loads that pickle. Missing `model.pkl` fails the run. Never fall back to in-process fit when `artifact_prefix` is set. Keep both champion shapes live: bundle-backed (`sandbox.py`) and legacy recipe-only (`scoring.py`).

## Sandbox path (`sandbox.py`)

- **`fit_champion_model()`** (called post-commit from `../training/promotion.py` for champions and new shadow-set challengers): materializes labeled data, runs `train.py`, smoke-tests `predict.py` against holdout using read-back bytes (`_SMOKE_MODEL_PKL`), and persists `model.pkl`, `feature_columns.json`, and `negative_sample_rate`.
- **`check_scorability()`** (after champion fit): runs today's inference anchor count and feature query under `BATCH_QUERY` without a sandbox; promotion rolls back failures or timeouts over budget.
- **`score_via_sandbox()`** (cadence predict): loads `model.pkl`, materializes unlabeled features at cutoff, sends exact `feature_columns.json` columns/order (filling missing/null with `0`, failing on present non-numeric values to block schema drift; legacy fallback only when `feature_columns.json` is absent), and runs `predict.py`.

**Safety and limits:**

- Validate `features.sql` (including no trailing `LIMIT`/`OFFSET`/`SETTINGS`) before querying. Run as acting user with `CALCULATE_BLOCKING_ALWAYS` and `LABELER_QUERY_MODIFIERS` (anchors still read identity from `raw_persons`).
- Reject duplicate SQL column names, non-unique `distinct_id`, missing training labels, or `> _MAX_FEATURE_COLS` columns before typing.
- Check exit codes in `_write_file()` (providers report failed writes via exit code, not exception).
- Treat script outputs as untrusted: redirect logs to `data/script.log` (`_script_command()`, bounded tail on error), size-gate readbacks inside the sandbox (`_readback_command()` with `head -c` cap+1 vs `_MAX_READBACK_BYTES`), validate `output.json` types/ranges, inspect `scores.parquet` footer before decoding, read only the two contract columns, and reject duplicate scored persons.
- Timeouts: `_TRAIN_TIMEOUT_S` (300s) vs `_PREDICT_TIMEOUT_S` (120s), `_SANDBOX_TTL_S` backstop. Modal enforces `block_network`; local Docker does not and mounts checkouts read-write (no-egress is production-only). Hogland maps only `DEFAULT_BASE`.

## Scoring, prior correction, and emission (`scoring.py`, `failures.py`)

`run_inference_for_pipeline()` wraps `score_population()` (shared with `--dry-run`, so dry runs enforce identical date guards).

- **`ScoringWindow`:** sets live vs backfill, UTC day-start cutoff (even live, so retries and backfills get identical anchors), and emit timestamp once per run.
- **Refused dates:** future dates, backfills past `drop_events_older_than` (ingestion silently drops them), backfills on person-property-filtered populations, and backfills of recipe-only/stub champions (they fit at `now()`).
- **In-process recipe security:** `scoring.py` is the only place importing `model_class` via `importlib`. Keep `validate_model_class()` (`../training/recipe_validation.py`) ahead of import; it is the sole guard. Sort training rows by person, seed stochastic estimators from pipeline id unless set, pin `n_jobs=1`, keep full precision.
- **Row-count and rolling checks:** verify materialized rows against `count_inference_anchors()` / `count_training_anchors()` (catches inner-join drops). Above `MATERIALIZE_ROW_LIMIT`, use `rolling_selection()` (read [Dataset](../dataset/AGENTS.md) for ranking) and record `rows_eligible`. Live runs also record best-effort `coverage` (`BATCH_QUERY`) and `likely_count` / `likely_threshold`.
- **Single prior correction:** applied **once** in `score_population()` via `corrected_probability()` (`logit(p) + log(r)`). `$autoresearch_p_y` and the person property hold corrected scores; `$autoresearch_p_y_raw` holds raw; `AutoresearchRun.negative_sample_rate` holds `r` (bundle reads model's rate, recipe measures at fit, stub uses `1.0`). Never correct in a scoring route.
- **Emission and race guards:** map `person_id` -> current `distinct_id` via personhog `get_persons_by_uuids` (never event history; coerce UUIDs to `str`). Emit one `capture_batch_internal()` batch with deterministic UUIDs per `(pipeline, model, date, person)`. Fail on any rejected event or capture warning. Re-check `_require_still_champion()` and `_still_writes_person_property()` right before emit.
- **Failures (`failures.py`):** `classify_failure()` tags `limit_exceeded`, `query_failed`, `model_load_failed` (repeatable) vs `other` (retryable); promotion reads `scheduled=True` runs only. Keep `--backfill-days` small locally to avoid flooding Kafka.

## Person property writes and cleanup (`person_property.py`)

Live champion events `$set` `output_person_property` only while `write_person_property` is on (default off for new pipelines) and the pipeline is not archived. `remove_output_person_property()` (`AutoresearchPropertyCleanupWorkflow` on toggle-off, archive, or delete) pages champion predictions with `$set`, unsets persons still holding the property via `capture_batch_internal()`, and checks `cleanup_stop_reason()` before each page (stops if re-enabled or another live pipeline writes the same property). Records a `property_cleanup` run except after delete.

## Query budget (`../query.py`)

Entry points pass `QueryContext` explicitly to `run_hogql()`.

| Path                                                                                 | Context             | Limit and workload                                |
| ------------------------------------------------------------------------------------ | ------------------- | ------------------------------------------------- |
| `activity_run_inference`, `activity_run_shadow_scoring`                              | `SCORING_QUERY`     | `QUERY_ASYNC` (600s), `OFFLINE`, capacity backoff |
| `activity_run_validation`, `check_scorability()`                                     | `BATCH_QUERY`       | `QUERY_ASYNC` (600s), `OFFLINE`                   |
| `fit_champion_model()`, `materialize-features`, `/validate`, `/validate_online`, CLI | `INTERACTIVE_QUERY` | `QUERY` (60s), `DEFAULT`                          |

`SCORING_QUERY` retries `RATE_LIMITED` errors (~30s/60s/120s with jitter and heartbeats); other contexts fail fast. Training keeps the 60s gate on purpose. Update timeouts in `../temporal/workflows.py` when adding sequential queries.

## Shadow scoring

Live champion runs only (no backfills). Scores every other model in `shadow_set()` (`../training/shadow_set.py`) on the champion's exact scored persons; mismatched sets fail that shadow model.

- Deduplicate feature queries by `features_sql_digest()` (caching failures) and release results after the last consumer.
- Emit person-less events (`$autoresearch_model_role: "shadow"`, no `$set`, no person processing, unique `_shadow_distinct_id()` per `(model, person)` to avoid ingestion dedup; validation keys on `$autoresearch_person_id`). Re-check `_require_still_in_shadow_set()` before emit. Rolling ranking ignores shadow events.
- Each shadow writes its own `AutoresearchRun` (`metrics["shadow"]`, `scheduled=False` so `find_unscorable_champion()` ignores it). Stop starting new shadows after `SHADOW_TIME_BUDGET_S` (20m).
- **Deferred sweep mode (`defer_shadows` -> `score_shadow_set_for_run()`):** champion saves scored person IDs in object storage (`scored_persons_key`) + `scored_persons_digest` (under Temporal payload cap). Deferred anchors bind them in one CTE (`build_fixed_anchors_sql()`, filtered through `_person_rows_sql()` for still-live persons). Delete stored IDs on finish/skip; skip if date passed or model promoted since.

Read [Dataset](../dataset/AGENTS.md) before changing cutoffs/anchors, [Evaluation](../evaluation/AGENTS.md) before changing event properties, and [Management](../management/AGENTS.md) for `autoresearch_score`.

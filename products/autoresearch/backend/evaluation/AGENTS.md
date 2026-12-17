# Evaluation

Online validation of matured predictions against realized outcomes, plus likelihood segment thresholds. Distinct from `../dataset/validation.py` (pre-flight viability).

## Entry points and boundaries

- **`online_validation.py`:** `run_online_validation_for_pipeline()` is called by `AutoresearchValidationWorkflow` (read [Temporal](../temporal/AGENTS.md) for scheduling) and `autoresearch_validate_online` (read [Management](../management/AGENTS.md) for CLI flags). Runs HogQL as the acting `user` (default: pipeline creator).
- **`maturity.py`:** defines `OUTCOME_INGESTION_GRACE` and `matures_at()`. Shared by `find_pending_validation_dates()` and the pipeline's `first_check_expected_at` so they never disagree. Keep imports lightweight; the facade reads it without loading sandbox dependencies.
- **`history.py`:** `latest_validation_runs()` returns the newest completed validation run per `(date, horizon)` for `online_performance()` and the training brief (`../training/realized_context.py`). `AutoresearchModel` stores only the newest date; history lives on `AutoresearchRun` so archived champions keep their evidence.
- **Same target contract:** reuse `build_target_condition()` from `../dataset/labeling.py` and exclude `autoresearch_prediction` events so realized outcomes match training labels.

## Idempotency, locking, and query bounds

```text
completed inference runs (prediction_date D, horizon_days, rows_scored)
  -> D + horizon 00:00 UTC + OUTCOME_INGESTION_GRACE <= now
  -> find_pending_validation_dates() [Postgres only, no events scan]
  -> _claim_date() [RUNNING run under pipeline row lock]
  -> _fetch_predictions (1 query/model) x _fetch_realized_labels -> metrics -> single tx
```

- **Keep `find_pending_validation_dates()` as the sole selector** and keep `_claim_date()` under the pipeline row lock so scheduled and manual runs stay idempotent and race-free.
- **Group key is `(prediction_date, horizon_days)`:** models scored on the same date under different horizons validate separately. A group is done when a `COMPLETED` validation run matches the inference runs' per-model `n_expected` (fallback `n_scored` for older runs; keep writing both). A later rescore or new shadow model reopens the group. `FAILED` runs retry; `RUNNING` validation claims or inference runs hold a group only until `STALE_RUN_AFTER`.
- **Single-activity payload rule:** run all HogQL queries and sklearn metrics inside one Temporal activity; never pass prediction sets through workflow state.
- **Bound every ClickHouse query:** bare HogQL `SELECT` silently caps at 100 rows, and HogQL caps any query at 50,000 rows regardless of `LIMIT`. Fetch predictions with **one query per model**, bounded by `rows_scored`. Restrict realized-label scans to the predicted persons in UTC `[D 00:00, D + horizon 00:00)`.
- **Row-count tolerance:**
  - More rows than `rows_scored`: always fails the date (stray events).
  - Fewer rows while inference run age < `_LOST_PREDICTIONS_AFTER` (1 day): fails so retries wait for backfill ingestion.
  - Fewer rows after 1 day: loss `<= _MAX_LOST_PREDICTIONS_FRACTION` (1%) validates on found persons and records `n_expected` and `n_missing` in `per_model`; larger loss fails until rescored.
- **Atomic write and race check:** inside the final transaction, re-read the group's inference runs (fail if another run started/finished mid-query), lock `AutoresearchModel` rows for the newest-date guard, and commit model updates + validation run together.
- **All emitting models scored:** every model (champion and `shadow`) that emitted on the date is evaluated regardless of its current role. If a model is deleted mid-validation, record it as `deleted` in `per_model`, skip its model update, and do not reopen the group. Deleted models drop out of candidates with their inference runs.

## Metrics and edge cases

- **Single-class dates:** only realized AUC and its 95% Hanley-McNeil interval (`realized_auc_ci_low` / `realized_auc_ci_high`) require both classes (single-class records `single_class_no_auc`; zero positives sets average precision to null). Brier, calibration error, quantile calibration bins, lift, and confusion counts are still recorded.
- **Calibration bins vs ECE:** keep `_expected_calibration_error` at 10 equal-width bins so historical and new dates stay comparable; use `_quantile_calibration_bins` (up to 10 quantile bins, equal scores grouped) for rare targets where equal-width bins collapse into bin 0.
- **Tie handling:** `_lift_at_k` splits boundary ties fractionally (order-independent). `_confusion_counts` (`top_10`, `top_20`, `likely`) flags whole tied persons so `n_flagged` can slightly exceed k. `likely_threshold` uses the cut point from prior checked dates so counts match what the Predictions tab showed.
- **Day-one emptiness and late events:** predictions mature after `horizon_days`; zero validated dates on a new pipeline is expected (backdate locally via `autoresearch_score --prediction-date` or `--backfill-days`, respecting `drop_events_older_than_seconds`). Completed dates are never revisited; outcome events ingested after `OUTCOME_INGESTION_GRACE` count as negatives.

## Segment thresholds (`segment_thresholds.py`)

- **Cut points:** `Possible` starts at `base_rate`; `Likely` starts at `min(LIKELY_LIFT * base_rate, (base_rate + 1) / 2)`.
- **Base-rate fallback chain (`base_rate_source`):**
  1. `realized`: pooled emitted champion `n_positive / n_scored` across the newest `BASE_RATE_DATES` checked dates once total positives reach `MIN_BASE_RATE_POSITIVES`.
  2. `training`: pre-sampling `training_population` / `training_positives` stored by `fit_champion_model()` on model `metrics` (subject to the same positive floor).
  3. `fixed`: fallback fixed pair for older champions without stored counts.
- **Downstream immutability:** saved cohorts, flags, and workflows store the absolute cut point and do not update when `base_rate` later moves.
- **Calibration warning:** `champion_score_calibration()` flags champions whose mean score drifts far from the realized rate (for example, class weighting or resampling in `train.py` is not corrected at scoring time).

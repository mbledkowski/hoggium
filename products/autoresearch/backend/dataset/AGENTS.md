# Dataset

Shared SQL definitions for population membership, positive/negative labels, T0 anchors, sampling, and pre-flight viability. Both [Training](../training/AGENTS.md) and [Inference](../inference/AGENTS.md) compile against this package so row semantics never drift.

## Anchor and labeling contract (`labeling.py`)

- **Single source of truth:** wizard live estimate, training (`build_training_features_sql()`), and inference (`build_inference_anchors_sql()`) all share `labeling.py`. Keep training `labeled_anchors` and inference anchors symmetrical: they must differ only in cutoff, labels, and folds.
- **Training example `(person_id, T0, label)`:** `label = 1` when the target event fires in `[T0, T0 + horizon_days)`.
- **Deterministic UTC-midnight T0:** `T0` is a deterministic hash of `person_id` placed at a fixed fraction of `[first_ts, cutoff_ts)` so anchors stay stable across runs and spread across the lookback (avoiding calendar overfitting). Never use `hash % span`, which shifts whenever `now()` moves. Snap the anchor to UTC midnight so `cutoff_ts` and every `T0` land on UTC midnight, matching `ScoringWindow` in [Inference](../inference/AGENTS.md). Part-day T0s inflate holdout AUC. Models trained this way record `anchor_alignment: "utc_day"` (`ANCHOR_ALIGNMENT`).
- **`first_ts` start:** for event-defined populations (`performed_event_within_days` with an event, `ever_performed_event`, `ever_performed_target`), `first_ts` is the user's first population event. Other populations start at the user's first event of any kind.
- **Holdout fold:** `NUM_FOLDS = 5` with fold `0` as holdout everywhere. Changing either invalidates comparison with stored `holdout_score` values.
- **Per-user-at-T0 evaluation:** evaluate every population kind and event-property filter **per user at T0** (`HAVING` in training) and **as of cutoff** at inference. Only person-property filters apply up front via `raw_persons`. Evaluating membership as of `now()` leaks post-T0 outcome activity and strips out positive adopters on target-exclusion populations.
- **`{anchors}` substitution:** `_substitute_anchors()` is quote-aware, strips SQL comments and trailing `;`, and preserves `{anchors}` inside string literals. Its contract is part of the agent brief in `../training/runner.py`.

## Sampling and rolling selection

- **Training case-control sampling:** `TrainingSample.plan()` keeps all anchors within `TRAINING_SAMPLE_BUDGET` (`MATERIALIZE_ROW_LIMIT * TRAINING_SAMPLE_HEADROOM`). Above it, it keeps all positives and hashes negatives with `cityHash64(concat('sample:', person_id))` under rate `r` (stable per person, independent of T0 and fold hashes). If positives alone exceed the budget, it raises `TrainingSampleTooLarge`. Pass the same `negative_sample_rate` to `build_training_features_sql()` and `build_random_t0_labeler_sql()`. Holdout AUC is invariant; scoring corrects predicted probabilities (read [Inference](../inference/AGENTS.md) when touching prior correction).
- **Inference rolling selection:** only training samples. At or above `MATERIALIZE_ROW_LIMIT`, `build_inference_anchors_sql()` takes a `RollingSelection` (`rolling_selection()`) keeping `limit` anchors ordered by: never scored by this pipeline, oldest live non-shadow `autoresearch_prediction` within `scored_lookback_days`, most recent member event, then person hash. `scored_lookback_days` is `max(2 * rotation_days, ROLLING_SCORE_MIN_LOOKBACK_DAYS)` so persons scored at rotation start never rank as never-scored. Backfill events are person-less and ignored. Every key reads pre-cutoff events so retries select identical people.

## Query safety and ClickHouse invariants

- **Strict filter compilation:** `_compile_population_filters()` raises on cohort filters, unknown operators, or filters missing `type`. Never silently skip unsupported filters.
- **Never read `person.*` on an events scan:** that joins the whole persons table and times out on high-volume projects. Route identity (`IDENTIFIED_USERS_ONLY`) and person-property filters through `_person_rows_sql()`, which queries `raw_persons` pruned to member IDs.
- **Prune by `event` whenever possible:** `person_id` is not in the events sort key, so `person_id IN (...)` does not narrow an any-event scan. Population kinds set `member_predicate` to filter on `event` (except when an event-property filter forces an any-event scan).
- **Exclude own prediction events:** add `_own_events_excluded_clause()` to every new activity scan so emitted `autoresearch_prediction` events cannot keep users perpetually eligible.

## Pre-flight validation (`validation.py`) and templates (`templates.py`)

- **Advisory only:** `validate_pipeline_definition()` (headless via `autoresearch_validate`) checks `MIN_TRAINING_ROWS` (100), `MIN_POSITIVE_EXAMPLES` (20), `MIN_NEGATIVE_EXAMPLES` (20), and `MIN_IDENTIFIED_FRACTION` (0.5) over unclamped `training_lookback_days`. It returns `ValidationResult` warnings rather than raising. `start_training()` and `autoresearch_train` must NOT enforce it (local thin datasets must stay trainable); the UI confirms overrides on first run.
- **Live estimate accuracy:** combines `build_eligible_count_sql()` (using the same snapped cutoff) with the sampled labeler (`LIVE_ESTIMATE_SAMPLE_LIMIT`) to apply the per-user-at-T0 `HAVING`. Never estimate training rows with a row-mode population filter as of today (a population window <= horizon counts zero).
- **Error codes:** `invalid_definition` (bad definition, no retry), `too_expensive` (ClickHouse timeout or query memory limit, usually a population with no event of its own; no retry), `unavailable` (transient/cluster issue; retryable). `population_too_large` is `info` for sampling/rolling, and `error` only when positives alone exceed the training budget. `low_positives`, `low_negatives`, and `horizon_exceeds_lookback` are errors.
- **Templates (`templates.py`):** resolve to the exact custom pipeline config shape (no separate downstream template branch). Target-relative kinds compile against `build_target_condition()` (matching action matchers, not display names). `resolve_activity_event()` selects `$pageview` -> `$screen` -> `$autocapture`.

## Adding a new population kind

Update all four places together:

1. Semantic spec in `templates.py`.
2. Compiler registered in `_POPULATION_KIND_COMPILERS` in `labeling.py` (supporting both row mode and anchor mode; `POPULATION_KINDS` derives from this registry).
3. Required-key rules in `PopulationDefinitionField` in `../presentation/views/serializers.py` (matches `resolve_target()`).
4. Add to `TARGET_RELATIVE_KINDS` in `labeling.py` if target-relative (hand-maintained list; omitting it raises at query time).

# Signal emission pipeline

Emits Signals from external data imports (Zendesk, GitHub, Linear, …) and internal products (Conversations) into the Signals workflow (`products/signals/backend/facade/api.py:emit_signal`). `description` is embedded for semantic search, so write it source-agnostic and meaning-dense.

## Architecture

### Shared pipeline (`pipeline.py`)

1. **Record fetcher** — per-source callable on the config.
2. **Emitter** — record dict -> `SignalEmitterOutput` or `None` to skip.
3. **Admission** — records funding on the signal's spend receipt before billable work; retries reuse that decision. Open receipt protects accepted work through buffering and the triggered report pass, even if limits are reached later. Finalization ends admission. Explicit later reruns still check current limits.
4. **Summarization** — optional LLM summary for long descriptions.
5. **Actionability filter** — optional LLM filter. Teams steer per source via `SignalSourceConfig.config`: `steering` (plain-language rules) and `default_not_actionable` (flips the default keep posture). Injection escapes braces and caps length; every canonical actionability prompt must keep the `When in doubt, classify as ACTIONABLE` anchor. The gate sees only the description unless the source declares `actionability_context_fields` (extra keys rendered in a `<record_metadata>` block; a steered gate gets all of `extra`). See `steering.py`, `_prompts.py`.
6. **Emission** — emits surviving outputs via `emit_signal`.

### Direct sources

Error tracking and health checks call `emit_signal` directly (no shared pipeline). `emit_signal` still admits and applies the steering gate for `(source_product, source_type)` pairs listed in `contracts.DIRECT_STEERABLE_SOURCES` (`direct_gate.py`). Rules: no steering text -> no LLM call, no behavior change; steering text -> filtered by that text alone (no built-in actionability criteria). Model errors fail open. Dropped signals report `signal_data_source_filtered` / `steering_rejected`.

Error tracking also runs a deterministic issue filter before `emit_signal` (`issue_filters` key, `contracts.ISSUE_FILTERS_KEY`), evaluated by the alert filter evaluator. A filter that cannot be evaluated drops the signal (`signal_source_filter_dropped`). Dropped signals never fire `signal_emission_started`.

`DIRECT_STEERABLE_SOURCES` and the registry must stay disjoint (`tests/test_direct_gate.py`). Frontend roster `steerable` flags in `products/signals/frontend/inbox/components/config/agentRosterMeta.ts` must mirror the same set.

### Registry (`registry.py`)

Maps `(source_type, schema_name)` to config. All emitters auto-register at module load. External sources use `ExternalDataSourceType` values; internal sources use string ids (e.g. `"conversations"`).

### Record fetchers

- **Data warehouse** (`fetchers/data_warehouse.py`) — HogQL over warehouse tables. Supports `scope_field` + `scope_config_key` (declared in `contracts.SCOPE_CONFIG_KEYS`, e.g. Linear team ids) for `IN` narrowing; absent/empty/malformed scope list means no narrowing. Supports saved `hogql_filter` (`contracts.HOGQL_FILTER_KEY`) bound to catalog version and ANDed before limit (`source_filters.py`); malformed filter value drops the row, malformed/unreadable saved filter raises (stop, do not read unfiltered rows). Failed filtered windows are stored per schema in `SignalSourceFilterState` and resumed; `complete_fetch` clears only when the processed window covered it. Fetches read oldest first; `cursor_id_field` breaks timestamp ties.
- **Grouped warehouse** (`fetchers/grouped_warehouse.py`) — for high-volume one-row-per-occurrence tables (Datadog spans/logs). Reads a fixed trailing window (`GROUPED_WINDOW_DAYS`), ignores `last_synced_at`; dedupe relies on ledger + weekly fingerprint. Aggregates once, reads up to `GROUP_SCAN_LIMIT` noisiest groups, skips groups already in `SignalEmissionRecord`, keeps first `max_records`. Set `record_processed_outputs=True`. Runs on offline workload as signals ClickHouse user. Hash group key into `source_id`, keep weight below 1.0, add `week_period(last_seen)` to key (max once per ISO week). Rejects `scope_field`.
- **Conversations** (`fetchers/conversations.py`) — Django ORM over Postgres tickets/comments. Empty tickets marked processed at fetch time; actual outputs use `record_processed_outputs` so admission refusal keeps them eligible. Snapshot keys include last-message time. Coordinator preserves pre-fetch timestamp for the ledger.

### Data import sources

Parent data-import workflow finishes, then spawns emit-signals child (`emit_signals.py`) if enabled. Child fetches then runs shared pipeline.

### Conversations source

Hourly Temporal coordinator (`conversations_coordinator.py`) fans out per-team child workflows (batched, ~50 concurrent).

### Gating

All sources require AI consent (`organization.is_ai_data_processing_approved`) and an enabled `SignalSourceConfig` for the matching `source_product`/`source_type`.

## Adding a new source

1. Add emitter module in this directory. Define queried fields, pure emitter (record dict -> output or `None`), `record_fetcher`, optional actionability/summarization prompts, and export config constant. Avoid PII unless required to locate the entity; prefer opaque ids/URLs. Exception: issue author handle + association when triage needs it (see `github_issues.py`); keep handle/relationship only. Declare identity-bearing selected columns in `unloggable_fields`. `_TELEMETRY_EXCLUDED_EXTRA_KEYS` in `facade/api.py` excludes identity keys from emission telemetry.
2. Register in `registry.py` inside `_register_all_emitters()`.
3. Add tests in `tests/` (valid, missing/empty required fields parameterized, extra fields). Add realistic fixture in `tests/conftest.py`.
4. Run: `pytest products/signals/backend/emission/tests/`

## Local testing

`emit_signals_from_fixture` runs the full pipeline against `products/signals/eval/fixtures/` without a real import. Requires `DEBUG=True`. Reads team `SignalSourceConfig.config` steering keys like production.

```bash
DEBUG=1 ./manage.py emit_signals_from_fixture --type zendesk --team-id 1 --limit 1
DEBUG=1 ./manage.py emit_signals_from_fixture --type github --team-id 1 --limit 2
DEBUG=1 ./manage.py emit_signals_from_fixture --type linear --team-id 1
DEBUG=1 ./manage.py emit_signals_from_fixture --type conversations --team-id 1 --limit 2
```

`--type`: `zendesk|github|linear|conversations`.

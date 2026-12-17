# Management commands

Headless CLI entrypoints covering the full lifecycle locally. Every command calls the same backend functions used by the API and Temporal. Keep them thin: logic belongs in the target package, and modeling options belong on the pipeline definition rather than CLI flags.

**Flag bypass:** all commands bypass the `autoresearch` feature flag for local testing, except `autoresearch_train` without `--stub` (its sandbox agent calls the flag-gated API, so the command refuses teams without the flag upfront).

## Running locally

Use `bin/dev-exec` (mise sets `CLICKHOUSE_DATABASE=posthog` and `DEBUG=1`):

```bash
bin/dev-exec python manage.py autoresearch_train --create --team-id <TEAM> \
  --target <EVENT> --name '<NAME>' --horizon 30 --user-id <UID> --stub
```

Outside `bin/dev-exec`, prefix with `CLICKHOUSE_DATABASE=posthog DEBUG=1`. Ad-hoc scripts calling `sync_execute` directly must wrap calls in `tag_queries(product="autoresearch", ...)` or raise `UntaggedQueryError`.

## Commands

- **`autoresearch_train`** -> `../training/runner.py` (real) or `../training/stub.py` (`--stub`).
  Flags: `--pipeline-id | --team-id --target --name --horizon --create --stub --user-id --iterations`.
  `--pipeline-id` and `--create` are mutually exclusive. `--create` and real training require `--user-id` (team member); refuses archived pipelines.
  **Default to `--stub`** (free, deterministic) unless specifically testing the agent. A real run spends LLM budget and requires a working Tasks sandbox and MCP server; if MCP tools fail to load, the run burns its budget and fails with `"Agent recorded no iterations before the run ended."`
- **`autoresearch_score`** -> `../inference/scoring.py`.
  Flags: `--pipeline-id --user-id --dry-run --seed-fixture-bundle --prediction-date --backfill-days`.
  `--prediction-date` and `--backfill-days` are mutually exclusive (refuses future dates, non-positive windows, and dates older than the team's `drop_events_older_than`). Backdating is the only local way to generate matured predictions without waiting out the horizon.
  `--dry-run` exercises the champion's real scoring path and date guards without emitting. `--seed-fixture-bundle` uploads and fits the fixture bundle via `fit_champion_model()` (needs a sandbox provider) before swapping it in as champion. `--user-id` defaults to the pipeline's creator.
- **`autoresearch_validate`** -> `../dataset/validation.py`.
  Flags: `--team-id --target --horizon --user-id`.
  No `--mode` flag. Runs fail-closed if `--user-id` is omitted. Not called by `autoresearch_train`, so a target that fails here still trains.
- **`autoresearch_validate_online`** -> `../evaluation/online_validation.py`.
  Flags: `--pipeline-id --user-id --dry-run`.
  `--dry-run` lists pending matured dates and inference counts. `--user-id` defaults to creator. Exits non-zero if any date fails (failed dates retry next pass).
- **`autoresearch_seed_demo`** (data seeder, requires `DEBUG`).
  Flags: `--team-id --users --days --seed --direct-clickhouse --dry-run`.
  Seeds identified users (600 default) with a learnable `report_shared` narrative plus the `"Shared a report externally"` action. Default mode sends events through capture so personhog creates resolvable persons; `--direct-clickhouse` skips person creation and leaves predictions person-less.

## Common local pitfalls

- **Verify `--team-id`:** demo data is not guaranteed to sit on team 1 or 2.
- **Train before scoring:** `autoresearch_score` emits nothing until a champion exists.
- **Keep `--backfill-days` small (10-15 days):** large backfills flood local Kafka ingestion and leave contiguous date gaps.
- **Pick high-volume engagement targets:** identified-only filtering drops anonymous traffic sharply on demo data.

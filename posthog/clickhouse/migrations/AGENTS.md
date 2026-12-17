# ClickHouse migrations

## Cluster setup

Three environments run the same roles and schema and differ only in size: development, US production, EU production. A migration targets a role in `NodeRole`, never a count.

Clusters per environment:

- `posthog` (main, `NodeRole.DATA`) - sharded, multiple replicas per shard. Holds sharded tables and `Distributed` read tables the app queries.
- Satellites - `ai_events`, `aux`, `batch_exports`, `endpoints`, `logs`, `metrics`, `sessions`, `ops`. Each is one shard with multiple replicas and owns one product area. `aux` holds general product pre-aggregates.
- Ingestion nodes - `ingestion-events`, `ingestion-medium`, `ingestion-small`, `ingestion-apm`, `ingestion-metrics`. Stateless, one shard per node, no replicas.

Shard/replica counts change over time. Never depend on them; read `system.clusters` when you need the shape.

### Verify against live clusters

The repo can trail the clusters. Before choosing `node_roles` for a new table, use the ClickHouse MCP to check dev, prod-us and prod-eu: where comparable tables live, which satellite tables the main cluster reads through `Distributed` tables, and that the new table names are unused. See the [Housekeeper MCP runbook](https://runbooks.posthog.com/services/clickhouse/concepts/housekeeper-mcp).

When precedents disagree, follow the newest migration for that table family and confirm it matches all three environments. A layout only some environments still run is mid-migration, not a pattern to copy. State the chosen cluster and the migration/check behind it in the PR description.

### Ingestion nodes

Ingestion nodes ingest Kafka data into a ClickHouse shard:

1. Create a writable `Distributed` table.
2. Create a Kafka-engine table.
3. Create a materialized view that reads Kafka and writes to the writable table.

For a non-sharded destination, pick one node for the `Distributed` table.

`NodeRole.INGESTION_METRICS` runs the same pattern for metrics: Kafka -> `Null` input table -> materialized views -> writable `Distributed` tables -> metrics4 storage tables on the `metrics` cluster (`NodeRole.METRICS`). In cloud, a metrics4 change targets those two roles. Migrations 0376 and 0379 removed metrics4 from `ingestion-apm` and `logs` in cloud; local stacks still run it there, so a metrics4 change also targets `INGESTION_APM` and `LOGS`.

## Local setup parity

No table may exist only in cloud. Every migration-created table must exist in local dev.

Cloud-only migrations are guarded:

```python
from posthog.run_mode import run_mode

operations = [...] if run_mode().is_deployed_cloud else []
```

Use `posthog.run_mode`, never a raw `settings.CLOUD_DEPLOYMENT` comparison (semgrep blocks it). Resolve the mode inside the call, not in a module constant, so `test_migrations.py` can re-import under a patched `posthog.settings.CLOUD_DEPLOYMENT`.

If a guarded migration creates a table, also add its SQL function to `posthog/clickhouse/schema.py`:

| Table type             | Tuple                              |
| ---------------------- | ---------------------------------- |
| MergeTree / base       | `CREATE_MERGETREE_TABLE_QUERIES`   |
| Distributed / writable | `CREATE_DISTRIBUTED_TABLE_QUERIES` |
| Kafka consumer         | `CREATE_KAFKA_TABLE_QUERIES`       |
| Materialized view      | `CREATE_MV_TABLE_QUERIES`          |
| Non-materialized view  | `CREATE_VIEW_QUERIES`              |
| Dictionary             | `CREATE_DICTIONARY_QUERIES`        |

Only exception: tables whose definition intentionally differs per environment and is not tracked in the repo (for example `events_json_ws_mv`).

## Migration basics

### `run_sql_with_exceptions`

All migrations use:

```python
run_sql_with_exceptions(sql, node_roles=[], sharded=False, is_alter_on_replicated_table=False)
```

- `sql`: SQL string or a function returning SQL.
- `node_roles`: defaults to `[NodeRole.DATA]`. Common values: `[NodeRole.DATA]`, `[NodeRole.INGESTION_SMALL]` (default ingestion role; pick small/medium/events per the clickhouse-migrations skill), `[NodeRole.INGESTION_METRICS]`, `[NodeRole.METRICS]`, `[NodeRole.AUX]`, `[NodeRole.ALL]` (rare).
- `sharded=True`: one operation per shard, for sharded tables.
- `is_alter_on_replicated_table=True`: run on one host per shard for `ALTER` on replicated tables.

### Table engines

From `posthog/clickhouse/table_engines.py` (all take `table`, `replication_scheme=ReplicationScheme.REPLICATED`):

- `MergeTreeEngine`, `AggregatingMergeTree`, `CollapsingMergeTree(table, ver=...)`, `ReplacingMergeTree(table, ver=...)`, `ReplacingMergeTreeDeleted(table, ver=..., is_deleted=...)`.
- `ReplicationScheme`: `NOT_SHARDED`, `SHARDED`, `REPLICATED` (noshard path in ZooKeeper).

`Distributed(data_table, sharding_key=None, cluster=None)`:

- Sharded read/write: set `sharding_key` (for example `"sipHash64(person_id)"`), default cluster.
- Non-sharded: omit `sharding_key`; for ingestion writable tables use `cluster=settings.CLICKHOUSE_SINGLE_SHARD_CLUSTER`.

## General rules

> [!CAUTION]
> Do not use `ON CLUSTER`; it is incompatible with the migration setup.

> [!CAUTION]
> Never write a `DROP COLUMN` migration on your own. A column drop can block releases. Step 1: ClickHouse team drops the column on the cluster. Step 2: add a matching `DROP COLUMN` migration only after step 1 is confirmed.

> [!INFO]
> Use `IF EXISTS` / `IF NOT EXISTS`. For `ALTER TABLE`, put the guard on the operation, not the table (`ALTER TABLE IF EXISTS ...` is invalid). Examples: `CREATE TABLE IF NOT EXISTS t ...`, `ALTER TABLE t ADD COLUMN IF NOT EXISTS c ...`, `ALTER TABLE t MODIFY COLUMN IF EXISTS c ...`, `ALTER TABLE t DROP COLUMN IF EXISTS c ...`.

> [!INFO]
> Do not write `CODEC(ZSTD(1))` on a column; the server already compresses with ZSTD. Declare a codec only when it beats the default, and check `ORDER BY` first. Delta codecs (`Delta`, `DoubleDelta`) help only when the column is near-sorted in storage order (a leading `ORDER BY` prefix). A timestamp bucketed as `toDate(timestamp)` or absent from the key is not sorted on disk, so `DoubleDelta` can lose to default ZSTD; `T64`/`Gorilla` do not depend on order. Pair a chosen codec with ZSTD as the second stage, for example `CODEC(DoubleDelta, ZSTD(1))`. Put codecs on the storage table only; `Distributed` and Kafka tables store nothing and keep declared codecs as inert metadata. In HCL, keep the abstract column codec-free and add codecs on the sharded instance with `patch_column` (see `posthog/clickhouse/hcl/README.md`).

> [!CAUTION]
> Never drop or recreate `kafka_events_json_ws` or `events_json_ws_mv`. The MV definition differs per environment and is not fully tracked in the repo; dropping/recreating from repo SQL breaks ingestion. Route any change through the ClickHouse team.

> [!INFO]
> A PR with a ClickHouse migration must be migration-only. Allowed with it: the migration file (`posthog/clickhouse/migrations/0NNN_*.py`), SQL definition files it depends on, and tests that directly exercise that migration/SQL. If app code needs the new schema, merge the migration PR first.

## Patterns

### Replicated, non-sharded table (main cluster)

Use `ReplicationScheme.REPLICATED`. Run on `[NodeRole.DATA]`. Reserve for small tables the main cluster needs locally (joins, dictionary sources). Product rollups/pre-aggregates belong on a satellite.

### Satellite storage with a main-cluster read table

Store pre-aggregates/rollups on a satellite and read through a `Distributed` table on main, unless the app already connects to that satellite directly. A rollup of satellite-owned data stays on that satellite; general product pre-aggregates go to `AUX`. Confirm the satellite with the live check. Create the `Distributed` table on the storage satellite too for ad-hoc reads. The storage table needs a different name from the read table because both exist on that satellite.

```python
operations = [
    run_sql_with_exceptions(STORAGE_TABLE_SQL(), node_roles=[NodeRole.AUX]),
    run_sql_with_exceptions(DISTRIBUTED_TABLE_SQL(), node_roles=[NodeRole.DATA]),
    run_sql_with_exceptions(DISTRIBUTED_TABLE_SQL(), node_roles=[NodeRole.AUX]),
]
```

The read table uses `Distributed(data_table=..., cluster=<storage satellite cluster setting>)`. Inserts can go through the `DATA` `Distributed` table. Operations that must run where storage lives (partition swaps, `ALTER`s, staging-table recreate) target that satellite via `ClickhouseCluster` with its `NodeRole`.

### Replicated, sharded table

Use `ReplicationScheme.SHARDED`. Create on `[NodeRole.DATA]` with `run_sql_with_exceptions(SHARDED_TABLE_SQL(), node_roles=[NodeRole.DATA])`.

### Distributed read table

`Distributed(data_table, sharding_key=...)` on `[NodeRole.DATA]`.

### Distributed writable table

Main-cluster (legacy): `[NodeRole.DATA]`. Ingestion layer (recommended): ingestion role, and for non-sharded tables set `cluster=settings.CLICKHOUSE_SINGLE_SHARD_CLUSTER`.

### Kafka table and materialized view

Main cluster (legacy): `[NodeRole.DATA]`. Ingestion layer (recommended): ingestion role (pick small/medium/events via the clickhouse-migrations skill).

`kafka_engine()` returns only the ENGINE clause; each table appends its own `SETTINGS`. Baseline:

```sql
SETTINGS kafka_skip_broken_messages = 100,
         kafka_num_consumers = {kafka_num_consumers(1)},
         kafka_thread_per_consumer = 1,
         kafka_poll_timeout_ms = 10000,
         kafka_flush_interval_ms = 7500,
         kafka_max_block_size = 100000
```

- `kafka_skip_broken_messages` must be set (default 0 blocks the consumer on one bad message). Skipped rows count in `KafkaRowsRejected`.
- `kafka_poll_timeout_ms` stays high; WarpStream does not support `fetch.min.bytes`.
- `kafka_thread_per_consumer` matters only when `kafka_num_consumers > 1`.
- Set `kafka_flush_interval_ms` explicitly (matches default 7500) so the table shows its flush interval.
- Leave `kafka_max_wait_ms` alone (user-profile setting).

Sizing: `kafka_max_block_size` is rows per insert (default ~1M; we reduce it). Start at 100000; lower for wide/fan-out rows; keep above ~1000. `kafka_num_consumers` is per node; total across the role must not exceed topic partitions and each consumer uses a `background_message_broker_schedule_pool_size` slot. Check live pool size with Housekeeper. Resolve with `kafka_num_consumers()` (returns 1 outside deployed cloud).

Changing a Kafka table/MV: columns/settings are fixed at creation, so drop and recreate Kafka table + MV together (0307; no `SYNC`, neither replicated). For MV SELECT-only change use `ALTER TABLE <mv> MODIFY QUERY` (0298, 0199, 0208). Never applies to `kafka_events_json_ws` / `events_json_ws_mv`. With no MV attached, offsets do not advance (lag, not loss) if `kafka_group_name` stays the same. Existing rows keep old shape; derived-column changes need backfill or a sentinel (0307).

Repo is not source of truth for Kafka settings. Read live values before changing:

```sql
SELECT name, engine_full FROM clusterAllReplicas('all', system.tables) WHERE engine = 'Kafka'
```

### Non-materialized view / dictionary

Views and dictionaries run on `[NodeRole.DATA]`.

## Recreating tables

If a replicated table is dropped and recreated in the same migration, use `DROP TABLE IF EXISTS ... SYNC` so the drop completes before CREATE (replicated metadata lives in ZooKeeper). `SYNC` is not needed for non-replicated objects (Kafka engine, Distributed engine, materialized view).

## ALTER operations

- Non-sharded replicated table: run on `[NodeRole.DATA]` with `is_alter_on_replicated_table=True` (runs on one host; replication propagates).
- Sharded table: run on `[NodeRole.DATA]` with `sharded=True` (once per shard).
- Distributed table: run on `[NodeRole.DATA]`.

## Ingestion layer pattern (recommended)

1. Data table on main cluster (`DATA`).
2. Writable `Distributed` table on ingestion nodes (`CLICKHOUSE_SINGLE_SHARD_CLUSTER` for non-sharded).
3. Kafka table on ingestion nodes.
4. Materialized view on ingestion nodes.

See migration 0153 for a complete example.

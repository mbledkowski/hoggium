# Data warehouse

This document describes the data warehouse in Hoggium.
It covers vendor imports, the import pipeline, and HogQL exposure.
Read it before you change a source, a pipeline step, or a warehouse table.

Binding rules live in [architecture](../architecture.md).
Product guides live in [../../products/warehouse_sources/AGENTS.md](../../products/warehouse_sources/AGENTS.md).
Vendor rules live in [../../products/warehouse_sources/sources/AGENTS.md](../../products/warehouse_sources/sources/AGENTS.md).
Source-test rules live in [../../products/warehouse_sources/backend/temporal/data_imports/sources/AGENTS.md](../../products/warehouse_sources/backend/temporal/data_imports/sources/AGENTS.md).

## Product map

| Product                   | Path                                | Owns                                                                                                                       |
| ------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `warehouse_sources`       | `products/warehouse_sources/`       | Vendor imports. Source and schema API. Models. The import pipeline (Temporal workflows, extract, load, CDC, destinations). |
| `warehouse_sources_queue` | `products/warehouse_sources_queue/` | The Postgres load queue between extractor and loader. Claim, retry, and recovery engine.                                   |
| `data_warehouse`          | `products/data_warehouse/`          | Warehouse API. Query engines. Direct query engines (`direct_*.py`). Schedules for schemas, CDC, and schema discovery.      |
| `managed_warehouse`       | `products/managed_warehouse/`       | DuckLake and Trino managed warehouse.                                                                                      |
| `warehouse_suggestions`   | `products/warehouse_suggestions/`   | Warehouse suggestions.                                                                                                     |
| `data_modeling`           | `products/data_modeling/`           | Saved queries and DAGs.                                                                                                    |
| `data_catalog`            | `products/data_catalog/`            | Data catalog.                                                                                                              |

Core `posthog/warehouse/` holds only a `README.md` (MS SQL driver install notes).
No warehouse logic lives there.
The prewarm helper lives at `posthog/warehouse_source_prewarm.py`.
Do not add warehouse code under `posthog/warehouse/`.

## PipelineV3 flow

The import pipeline has two sides.
The extractor gets data out of a source.
The loader writes staged data out.
The split between them is strict.

```text
source
  -> extractor (PipelineV3, Temporal activity)
  -> S3 parquet stage
  -> Postgres queue row (ExportSignalMessage)
  -> loader (run_warehouse_sources_load, own deployment)
  -> Delta Lake + destinations (s3, redshift, postgres, bigquery)
  -> POST_LOAD_STEPS / POST_IMPORT_STEPS
```

| Stage                          | Location                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Extractor entry                | `products/warehouse_sources/backend/temporal/data_imports/pipelines/pipeline_v3/pipeline.py`                                       |
| S3 staging                     | `pipeline_v3/s3/`                                                                                                                  |
| Queue producer                 | `pipeline_v3/postgres_queue/producer.py`                                                                                           |
| Loader                         | `pipeline_v3/load/`                                                                                                                |
| Queue consumer (Delta adapter) | `pipeline_v3/postgres_queue/consumer.py`                                                                                           |
| Destinations                   | `pipeline_v3/destinations_load/` (`writers/`, `builtin_writers.py`, `delivery.py`)                                                 |
| Loader entrypoint              | `products/warehouse_sources/backend/management/commands/run_warehouse_sources_load.py`                                             |
| Queue message                  | `pipeline_v3/messages.py` (`ExportSignalMessage`)                                                                                  |
| Queue SQL and engine           | `products/warehouse_sources_queue/backend/core/` (`batch_consumer.py`, `jobs_db.py`, `generic_jobs.py`, `health.py`, `overlap.py`) |

### Invariants

- The two sides share data only through S3 files and the queue row.
- The extractor never calls the loader.
- The loader never calls the source.
- The loader never branches on a source type, a vendor, or a schema name.
- A new load behavior is a generic write instruction that the extractor sets.
- The extractor sets: sync type, primary keys, partition settings, replace scope, write mode, destinations.
- Source concerns stay in the extractor, CDC included.
- Existing loader source-awareness is debt.
  Do not add to it.
  In `load/processor.py`, it imports from `cdc/`, deletes consumed webhook files, and looks up `SourceRegistry` to merge cursors.
  Move the source part to the extractor.
  Or turn it into a generic write instruction.

### Queue behavior

The queue is a Postgres queue in its own database.
It is the only path between the extractor and the loader.

- One row exists for each staged batch.
- An append-only status log sits beside each row.
- One batch loads at a time for each schema.
- A lease on `(team_id, schema_id)` lets one loader own a schema.
- Batches of a run load in order.
- A run with a failed batch stops.
- Fairness: a claim reads a bounded window of teams in round-robin order.
- One team's backlog does not block the others.
- A batch retries up to its maximum attempts.
- A shutdown for a deploy does not use an attempt.
- Sweeps reclaim batches from dead loaders.
- Sweeps fail jobs of failed runs.
- Sweeps fail runs that stalled or aged out.
- Partitions, claimable batches, and staged S3 files expire after a fixed number of days.
- A loader that falls behind longer than that must extract the data again.
- Health signal: `warehouse_pg_queue_oldest_unclaimed_batch_seconds`.
  It rises when loading stalls, for any reason.

## Code map

### Models

Models live in `products/warehouse_sources/backend/models/`.

| Model                                                      | File                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `DataWarehouseTable`                                       | `table.py`                                                                      |
| `DataWarehouseCredential`                                  | `credential.py`                                                                 |
| `ExternalDataJob`                                          | `external_data_job.py`                                                          |
| `ExternalDataSchema`                                       | `external_data_schema.py`                                                       |
| `ExternalDataSource`                                       | `external_data_source.py`                                                       |
| `ExternalDataDestination`, `ExternalDataSchemaDestination` | `external_data_destination.py`                                                  |
| `ExternalDataDestinationDelivery`                          | `external_data_destination_delivery.py`                                         |
| `ExternalDataSchemaOOMEvent`                               | `oom_event.py`                                                                  |
| Column annotations and statistics                          | `column_annotation.py`, `column_statistics.py`                                  |
| SSH tunnels, OAuth, pending credentials                    | `ssh_tunnel.py`, `custom_oauth2_integration.py`, `pending_source_credential.py` |

Other products import this product only through `backend/facade/`.
A facade returns contracts, never ORM objects.
See [03-products-and-isolation.md](03-products-and-isolation.md) for watched-model allowance crossings.

### Sources

- Vendor directories: `products/warehouse_sources/sources/<vendor>/`.
- Each vendor directory holds `__init__.py`, `source.py`, `_config.py`, and `tests/`.
- New vendors go here.
  Do not put vendor code under `backend/temporal/data_imports/sources/`.
- Vendors that other code imports (core-coupled vendors) stay in the product.
- Shared building blocks: `backend/temporal/data_imports/sources/common/`.
  - `rest_source/` — REST source base.
  - `sql/` — SQL source base.
  - `object_store/` — object-store source base.
  - `registry.py` — `SourceRegistry`.
  - `errors.py` — `auth_non_retryable_errors()`.
- Register each source with `SourceRegistry`.
- The loader finds `sources/<vendor>/source.py` on its own.
  No import list edit is needed.
- A new vendor still needs its `ExternalDataSourceType` enum member.
- `products/warehouse_sources/sources/source.template` holds the steps.
- A worker that runs syncs imports every vendor SDK at start.
  Setting: `TEMPORAL_PRELOAD_ALL_DATA_IMPORT_SOURCES` (default `true`).
  See `posthog/settings/temporal.py`.

### Pipeline layout

| Concern                               | Place                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Import workflow and activities        | `external_data_job.py`, `workflow_activities/`                                                                |
| Extractor                             | `pipeline_v3/pipeline.py`, `pipeline_v3/s3/`, `pipeline_v3/postgres_queue/producer.py`, plus the source class |
| Loader                                | `pipeline_v3/load/`, `pipeline_v3/postgres_queue/consumer.py`, `pipeline_v3/destinations_load/`               |
| Shared pipeline code                  | `pipelines/core/`, `pipelines/common/`                                                                        |
| Delta Lake reads, writes, maintenance | `pipelines/core/delta/`                                                                                       |
| Post-load side effects                | `POST_LOAD_STEPS` in `pipelines/common/load.py`                                                               |
| Post-import steps                     | `POST_IMPORT_STEPS` in `post_import_job.py`                                                                   |
| Queue SQL and claim/retry engine      | `products/warehouse_sources_queue/backend/core/`                                                              |
| Schedules (schema, CDC, discovery)    | `products/data_warehouse/backend/logic/data_load/service.py`                                                  |
| Per-environment config                | `DATA_WAREHOUSE_*` in `posthog/settings/data_warehouse.py`                                                    |
| Task queue names                      | `posthog/settings/temporal.py`                                                                                |

Read `backend/temporal/data_imports/pipelines/README.md` before you change the sync flow.
Read `backend/temporal/data_imports/README.md` before you debug an OOM, a repartition, a stuck load, a resync, or orphaned S3 data.

## Queues and settings

| Setting                                    | Location                             | Purpose                                                      |
| ------------------------------------------ | ------------------------------------ | ------------------------------------------------------------ |
| `DATA_WAREHOUSE_TASK_QUEUE`                | `posthog/settings/temporal.py`       | Main warehouse Temporal queue (`data-warehouse-task-queue`). |
| `DATA_WAREHOUSE_CDP_PRODUCER_TASK_QUEUE`   | `posthog/settings/temporal.py`       | CDP producer queue.                                          |
| `DATA_WAREHOUSE_METADATA_TASK_QUEUE`       | `posthog/settings/temporal.py`       | Metadata queue.                                              |
| `TEMPORAL_PRELOAD_ALL_DATA_IMPORT_SOURCES` | `posthog/settings/temporal.py`       | Imports every vendor SDK at worker start. Default `true`.    |
| `DATA_WAREHOUSE_*` sizes and timeouts      | `posthog/settings/data_warehouse.py` | Per-environment pipeline config.                             |

Queue names collapse under `DEBUG`.
Bind by setting name, not value.
See [08-async-work.md](08-async-work.md).

### Separate queue database

The queue lives in its own Postgres database.
`posthog/product_db_router.py` routes its models.
`posthog/settings/data_stores.py` builds the product writer and reader aliases.
It is one of the db-routing routes alongside the default, replica, and persons routes.
Do not query queue tables through the default database alias.

## HogQL exposure

| Surface                                    | Location                                                         |
| ------------------------------------------ | ---------------------------------------------------------------- |
| `DataWarehouseTable(S3Table)`              | `posthog/hogql/database/s3_table.py`                             |
| `WarehousePropertiesVirtualTable`          | `posthog/hogql/database/database.py`                             |
| `_DataWarehouseTablesTable` (system table) | `posthog/hogql/schema/system.py`                                 |
| Direct query engines                       | `products/data_warehouse/backend/direct_*.py` and `*_helpers.py` |

Direct engines:

- `direct_clickhouse.py`
- `direct_motherduck.py`
- `direct_mysql.py`
- `direct_postgres.py`
- `direct_query_engines.py`
- `direct_redshift.py`
- `direct_snowflake.py`
- `direct_trino.py`
- `direct_virtual_tables.py`

## Recipe: add a vendor source

Use the `implementing-warehouse-sources` skill.
It is the authority for source fields, errors, pagination, and HTTP calls.

Steps:

1. Read [../../products/warehouse_sources/sources/AGENTS.md](../../products/warehouse_sources/sources/AGENTS.md).
2. Copy `products/warehouse_sources/sources/source.template`.
3. Create `products/warehouse_sources/sources/<vendor>/` with `__init__.py`, `source.py`, `_config.py`, and `tests/`.
4. Import shared code only from `products.warehouse_sources.sources.sdk`.
   Tests may also import from `products.warehouse_sources.sources.sdk.testing`.
5. Import your own directory as `products.warehouse_sources.sources.<vendor>`.
   Do not import another vendor.
6. Add the `ExternalDataSourceType` enum member.
7. Register the source class with `SourceRegistry`.
8. Put vendor non-retryable errors in `get_non_retryable_errors()`.
   Use `auth_non_retryable_errors()` for the usual 401 and 403 map.
9. Keep the extractor/loader rule.
   The source writes staged batches only.
   The loader stays source-agnostic.
10. Add tests under `sources/<vendor>/tests/`.
    Vendor tests need no Postgres, ClickHouse, Redis, or Kafka.
11. Generate the config.
    Run `pnpm generate:source-configs`.
12. Run the tests.

```sh
hogli test products/warehouse_sources/sources/<vendor>/
```

Keep the change inside the vendor directory.
A vendor-only change gets the short merge-queue lane.
See `tools/warehouse_sources_vendor_selection.py`.

## Recipe: audit source coverage

Use the `auditing-warehouse-source-coverage` skill.
It dumps the real endpoint inventory credential-free.
It diffs the inventory against the vendor OpenAPI or GraphQL spec.
It records findings in `COVERAGE_GAPS.md` under `backend/temporal/data_imports/sources/`.

## Recipe: add an API version

Use the `warehouse-source-new-version` skill.
It covers version declaration, dispatch, pinning semantics, and deprecation metadata.
It covers migration scripts for `ExternalDataSource` repinning.

## Pitfalls

- The loader never branches on a source type.
  A new load behavior is a generic write instruction.
- The presentation layer never branches on a source type.
  Lint: `check-dwh-source-agnostic.py`.
- Source capabilities never import `data_warehouse` types.
  The source states what it supports.
  `data_warehouse` builds the tables, viewsets, and HogQL from that answer.
- Only `logic/source_inputs.py` (`SourceInputsStore`) reads or writes `ExternalDataSource.job_inputs`.
- Only `logic/source_credentials.py` reads or writes the `Integration` rows that hold typed-in source credentials.
- Every reader that reports a source status uses `effective_source_status` (`backend/source_status.py`).
- Stopping a schema's sync tears down its in-flight run through `backend/sync_teardown.py`.
  Setting `should_sync=False` alone leaves the workflow, the job, and the queued batches alive.
- A run outside the schema's schedule starts through `backend/ad_hoc_sync.py`.
  The schedule's stored input is always billable.
- `pipelines/core/` imports from no pipeline.
  `pipeline_v3/` imports from `core/` and `common/`.
- A watermark moves only when its batches are safe in every destination.
- A workflow change to emitted commands is gated with `workflow.patched(...)`.
  `external_data_job.py` and `post_import_job.py` have long-running executions.
- Code on the `django.setup()` path never imports `temporalio`, `deltalake`, or `pyarrow`.
- Keep the text of a raised error stable.
  Non-retryable maps match on it.
- An error that Hoggium causes is never shown as a customer error.
  Finalization marks it as a platform failure.
- Destination link-table editors in `backend/presentation/` need model classes.
  Route the model import through the facade allowance.
  See [03-products-and-isolation.md](03-products-and-isolation.md).
- Preload cost: `TEMPORAL_PRELOAD_ALL_DATA_IMPORT_SOURCES=true` imports every vendor SDK at worker start.
  Set it to `false` only for debugging.
- A push-based or streaming source never writes to the queue or to Delta itself.
  Its data lands in an S3 stage.
  An ordinary scheduled extraction run reads that stage as its source.

## Verification

```sh
hogli test products/warehouse_sources/backend/<path>
hogli test products/warehouse_sources/sources/<vendor>/
```

Run the tests for the files you change.

# HogQL and ClickHouse

This document describes the HogQL query pipeline and ClickHouse execution.
Read [../architecture.md](../architecture.md) for binding rules.
Read [09-data-warehouse.md](09-data-warehouse.md) for warehouse tables.
Read [07-services-and-ingestion.md](07-services-and-ingestion.md) for person data access.

## Pipeline stages

HogQL turns a query kind into ClickHouse SQL in seven stages.

| Stage        | Code                                                                                 | Role                                |
| ------------ | ------------------------------------------------------------------------------------ | ----------------------------------- |
| 1. Schema    | `frontend/src/queries/schema/*.ts`                                                   | TypeScript query definitions.       |
| 2. Generate  | `hogli build:schema`                                                                 | Produces the Python schema.         |
| 3. Parse     | `common/hogql_parser/` plus [posthog/hogql/parser.py](../../posthog/hogql/parser.py) | Parses HogQL text into an AST.      |
| 4. Resolve   | [posthog/hogql/resolver.py](../../posthog/hogql/resolver.py)                         | Resolves tables, columns and types. |
| 5. Transform | [posthog/hogql/transforms/](../../posthog/hogql/transforms/)                         | Rewrites the AST (28 modules).      |
| 6. Print     | [posthog/hogql/printer/](../../posthog/hogql/printer/)                               | Prints SQL per dialect.             |
| 7. Execute   | `execute_hogql_query` → `sync_execute`                                               | Runs ClickHouse SQL.                |

### Stage 1–2: generated schema

Query kinds are defined in TypeScript.
Source: `frontend/src/queries/schema/*.ts`.
Also: `frontend/src/types.ts`.

Build the Python schema with `hogli build:schema`.
Output: [posthog/schema.py](../../posthog/schema.py).
Size: 40,839 lines. Header says DO NOT EDIT.
Enums live in [posthog/schema_enums.py](../../posthog/schema_enums.py).

Never hand-edit [posthog/schema.py](../../posthog/schema.py).
Change the TypeScript schema, then run `hogli build:schema`.
Schema migrations live in `posthog/schema_migrations/`.

### Stage 3: parser

The parser is C++ with pybind11 bindings.
Source: `common/hogql_parser/`.
Files: `parser_python.cpp`, `HogQLParser.cpp`.
WASM/JS build: `parser_wasm.cpp`, `index.cjs`, `index.d.ts`.

Python wrapper: [posthog/hogql/parser.py](../../posthog/hogql/parser.py).

| Function                | Line |
| ----------------------- | ---- |
| `parse_expr`            | 608  |
| `parse_select`          | 655  |
| `parse_program`         | 678  |
| `parse_string_template` | 576  |
| Cached parse            | 493  |

Alternate backends exist: `hogql_parser_rs` shadow and alternate modes.
Divergence metrics compare backends.

Grammar files live in `posthog/hogql/grammar/`.
Rebuild with `hogli build:grammar`.

### Stage 4: AST and resolution

| File                                                                     | Role                        |
| ------------------------------------------------------------------------ | --------------------------- |
| [posthog/hogql/ast.py](../../posthog/hogql/ast.py)                       | AST node definitions.       |
| [posthog/hogql/json_ast.py](../../posthog/hogql/json_ast.py)             | JSON AST (de)serialization. |
| [posthog/hogql/compilation.py](../../posthog/hogql/compilation.py)       | Compilation entry.          |
| [posthog/hogql/resolver.py](../../posthog/hogql/resolver.py)             | Name and type resolution.   |
| [posthog/hogql/resolver_utils.py](../../posthog/hogql/resolver_utils.py) | Resolver helpers.           |
| [posthog/hogql/type_system.py](../../posthog/hogql/type_system.py)       | Type system.                |
| [posthog/hogql/context.py](../../posthog/hogql/context.py)               | Compilation context.        |
| [posthog/hogql/visitor.py](../../posthog/hogql/visitor.py)               | AST visitor base.           |

### Stage 5: transforms

Directory: [posthog/hogql/transforms/](../../posthog/hogql/transforms/).
28 modules.

| Module                                  | What it does                         |
| --------------------------------------- | ------------------------------------ |
| `lazy_tables.py`                        | Expands lazy/computed tables.        |
| `json_property_pushdown.py`             | Pushes JSON property filters down.   |
| `property_types.py`                     | Applies property type coercion.      |
| `logical_property_lowering.py`          | Lowers logical property expressions. |
| `materialized_ctes.py`                  | Materializes CTEs.                   |
| `in_cohort.py`                          | Rewrites cohort membership.          |
| `flag_calls_from_flag_evaluations.py`   | Rewrites flag evaluation calls.      |
| `flag_calls_in_lazy_joins.py`           | Flag calls inside lazy joins.        |
| `flag_calls_union.py`                   | Flag calls in unions.                |
| `order_by_pushdown.py`                  | Pushes order-by into subqueries.     |
| `projection_pushdown.py`                | Pushes projections down.             |
| `federated_join_merge.py`               | Merges federated joins.              |
| `grouped_clauses.py`                    | Groups clause handling.              |
| `cross_join.py`                         | Cross join handling.                 |
| `events_predicate_pushdown.py`          | Events predicate pushdown.           |
| `events_read_in_order.py`               | Ordered events reads.                |
| `fast_property_filters_first.py`        | Applies fast filters first.          |
| `exported_properties.py`                | Exported property handling.          |
| `clickhouse_property_resolution.py`     | ClickHouse property resolution.      |
| `preaggregated_table_transformation.py` | Preaggregated table rewrites.        |
| `metrics_time_bucket_bounds.py`         | Time bucket bounds for metrics.      |
| `negated_person_filters.py`             | Negated person filter handling.      |
| `state_aggregations.py`                 | State aggregation handling.          |
| `prompt_jev.py`                         | Prompt-related rewrites.             |
| `type_aware_simplification.py`          | Type-aware AST simplification.       |
| `trino/`                                | Trino-specific transforms.           |

### Stage 6: printers

Directory: [posthog/hogql/printer/](../../posthog/hogql/printer/).
One printer per dialect.

| Printer                   | Dialect                         |
| ------------------------- | ------------------------------- |
| `base.py`                 | Shared base.                    |
| `clickhouse.py`           | ClickHouse (primary).           |
| `hogql.py`                | HogQL round-trip.               |
| `trino.py`                | Trino.                          |
| `duckdb.py`               | DuckDB.                         |
| `postgres.py`             | Postgres.                       |
| `mysql.py`                | MySQL.                          |
| `snowflake.py`            | Snowflake.                      |
| `redshift.py`             | Redshift.                       |
| `access_control.py`       | Access-control aware printing.  |
| `events_json_document.py` | New events JSON document shape. |

Function modules sit beside printers: `duckdb_functions.py`, `mysql_functions.py`, `postgres_functions.py`, `redshift_functions.py`, `snowflake_functions.py`, `trino_functions.py`, `trino_date_arithmetic.py`, `trino_json.py`, `trino_lambda_aggregates.py`.

### Stage 7: database and table layer

Directory: [posthog/hogql/database/](../../posthog/hogql/database/).
Schema modules: [posthog/hogql/database/schema/](../../posthog/hogql/database/schema/).
About 45 table modules there plus helpers.

| Module                          | Table                      |
| ------------------------------- | -------------------------- |
| `events.py`                     | `events`                   |
| `persons.py`                    | `persons`                  |
| `groups.py`                     | `groups`                   |
| `system.py`                     | `system.*`                 |
| `information_schema.py`         | `information_schema`       |
| `sessions_v*.py`                | `sessions_v*`              |
| `logs.py`, `log_entries.py`     | logs cluster tables        |
| `app_metrics2.py`               | app metrics                |
| `flag_evaluations.py`           | flag evaluations           |
| `experiment_*_preaggregated.py` | experiment preaggregations |
| `marketing_*_preaggregated.py`  | marketing preaggregations  |

Read [posthog/hogql/database/schema/AGENTS.md](../../posthog/hogql/database/schema/AGENTS.md) before you change a table definition.

## Execution

Entry point: `execute_hogql_query()` in [posthog/hogql/query.py](../../posthog/hogql/query.py).
It delegates to [posthog/hogql_client/execute.py](../../posthog/hogql_client/execute.py).
ClickHouse access: `sync_execute()` in [posthog/clickhouse/client/execute.py](../../posthog/clickhouse/client/execute.py).
Connection pool: `get_client_from_pool` in [posthog/clickhouse/client/connection.py](../../posthog/clickhouse/client/connection.py).

`sync_execute` signature (shape):

```python
def sync_execute(
    query,
    workload: Workload = Workload.DEFAULT,
    team_id=None,
    ch_user=None,
    readonly=False,
    settings=None,
    ...
)
```

Pass `team_id` for single-team queries.
Pass `readonly=True` for read-only queries.
Always pass an explicit `Workload` at new call sites.

### Workload enum

Defined in [posthog/clickhouse/workload.py](../../posthog/clickhouse/workload.py).

| Value       | Meaning                                                                         |
| ----------- | ------------------------------------------------------------------------------- |
| `DEFAULT`   | Follows the caller. Resolves to `ONLINE` or `OFFLINE`. Avoid in new call sites. |
| `ONLINE`    | A person waits on screen for the result.                                        |
| `OFFLINE`   | No person waits: jobs, exports, backfills. Turns off hedged requests.           |
| `LOGS`      | Tables that exist only on the logs cluster.                                     |
| `METRICS`   | Metrics cluster tables.                                                         |
| `ENDPOINTS` | Endpoints (the product) queries.                                                |

`PINNED_CLUSTER_WORKLOADS` holds `LOGS` and `METRICS`.
Routing must not move those queries to the main cluster.
Read the skill `writing-clickhouse-queries` before you choose a workload.

## Query runners

Core runners: [posthog/hogql_queries/](../../posthog/hogql_queries/).
25 top-level modules plus subpackages: `groups/`, `insights/`, `web_analytics/`, `test/`.

### QueryRunner ABC

Defined in [posthog/hogql_queries/query_runner.py](../../posthog/hogql_queries/query_runner.py).

| Symbol                                | Line | Role                       |
| ------------------------------------- | ---- | -------------------------- |
| `QueryRunner(ABC, Generic[Q, R, CR])` | 2099 | Base class.                |
| `calculate()`                         | 2316 | Public calculate entry.    |
| `_calculate()`                        | 2326 | Subclass implements this.  |
| `run()`                               | 2732 | Executes the query.        |
| `to_query()`                          | 3476 | Builds the HogQL query.    |
| `get_cache_key()`                     | 3584 | Cache key.                 |
| `AnalyticsQueryRunner`                | 3958 | Analytics runner base.     |
| `QueryRunnerWithHogQLContext`         | 4117 | Runner with HogQL context. |

### Dispatch

`get_query_runner()` at line 760.
It is a long `if kind == ...` chain ending near line 1997.
`get_query_runner_or_none()` is at line 2000.

`RunnableQueryNode` union at lines 698–757.
58 members.

| Kind family    | Examples                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Core analytics | `TrendsQuery`, `FunnelsQuery`, `RetentionQuery`, `PathsQuery`, `LifecycleQuery`, `StickinessQuery` |
| Raw data       | `HogQLQuery`, `ActorsQuery`, `EventsQuery`, `SessionQuery`                                         |
| Web analytics  | `Web*Query`                                                                                        |
| Marketing      | `MarketingAnalytics*Query`                                                                         |
| MCP analytics  | `MCP*Query`                                                                                        |

Wrapper nodes unwrap before dispatch (lines 773–782): `DataTableNode`, `DataVisualizationNode`, `BIVisualizationNode`, `InsightVizNode`.

### Product runners

Eight products own runners under `products/<name>/backend/hogql_queries/`.

| Product               |
| --------------------- |
| `experiments`         |
| `metrics`             |
| `marketing_analytics` |
| `mcp_analytics`       |
| `error_tracking`      |
| `product_analytics`   |
| `web_analytics`       |
| `customer_analytics`  |

Product runners implement the approved `QueryRunner` base.
Location `backend/hogql_queries/` is the designated wiring location.
See [03-products-and-isolation.md](03-products-and-isolation.md).

## Warehouse tables in HogQL

Warehouse tables are queryable through HogQL.
`S3Table` is in [posthog/hogql/database/s3_table.py](../../posthog/hogql/database/s3_table.py).
`WarehousePropertiesVirtualTable` is in [posthog/hogql/database/database.py](../../posthog/hogql/database/database.py).
`DataWarehouseTable` is the warehouse table node.

One product owns the models and facade.

| Fact           | Location                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------- |
| Models         | `products/warehouse_sources/backend/`                                                        |
| HogQL wiring   | Core HogQL reads warehouse models (watched-models allowance)                                 |
| Usage tracking | [posthog/hogql/database/warehouse_usage.py](../../posthog/hogql/database/warehouse_usage.py) |

Read [09-data-warehouse.md](09-data-warehouse.md) for source sync, tables and destinations.

## Persons rule

All person and group access goes through the personhog client.
Never query person tables through the Django ORM or raw SQL.
Forbidden tables: `posthog_person`, `posthog_persondistinctid`, `posthog_cohortpeople`, `posthog_group`, `posthog_grouptypemapping` and override tables.

Identity questions go to personhog.
Use personhog for distinct-id resolution, point lookups and lifecycle writes.
Person properties, list hydration and search come from ClickHouse.
Use HogQL over `persons` through `ActorsQueryRunner`.

Read [07-services-and-ingestion.md](07-services-and-ingestion.md) for the routing pattern.

## ClickHouse migrations

Directory: [posthog/clickhouse/migrations/](../../posthog/clickhouse/migrations/).
Numbered migrations, latest near `0402` (about 400 files).

Read [posthog/clickhouse/migrations/AGENTS.md](../../posthog/clickhouse/migrations/AGENTS.md) before you write one.
Use the skill `clickhouse-migrations`.

Rules:

- Numbered files only.
- Never edit a landed migration.
- Never delete a historical migration.
- Group risky DDL in a new numbered file.

## New events schema dual-table testing

The native-JSON events table is behind rollout flags.
Backend CI runs test paths twice: legacy and new schema.

| Fact                                                     | Location                                                                                             |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Flag `CLICKHOUSE_HOGQL_USE_NEW_EVENTS_SCHEMA`            | CI env                                                                                               |
| Flag `BATCH_EXPORTS_NEW_EVENTS_TABLE_ROLLOUT_PERCENTAGE` | CI env, set to 100                                                                                   |
| Dual-run target list                                     | [.github/new-events-schema-targets.txt](../../.github/new-events-schema-targets.txt)                 |
| Printer for new shape                                    | [posthog/hogql/printer/events_json_document.py](../../posthog/hogql/printer/events_json_document.py) |

A narrowed PR run takes the paths its test selection reaches.
Add a path to the targets file when a test must run on both schemas.

## Recipe: add or change a query kind

1. Add or change the kind in `frontend/src/queries/schema/*.ts`.
2. Run `hogli build:schema`.
3. Commit the regenerated [posthog/schema.py](../../posthog/schema.py).
4. Add a `QueryRunner` subclass with `_calculate`, `to_query`, `get_cache_key`.
5. Put product-owned runners in `products/<p>/backend/hogql_queries/`.
6. Register the kind in `get_query_runner()` in [posthog/hogql_queries/query_runner.py](../../posthog/hogql_queries/query_runner.py).
7. Build HogQL through [posthog/hogql/ast.py](../../posthog/hogql/ast.py) and helpers.
8. Execute through `execute_hogql_query` → `sync_execute` with an explicit `Workload` and `team_id`.
9. Add the kind to `RunnableQueryNode` if it is a new top-level kind.
10. Add tests in the product or in `posthog/hogql_queries/test/`.

## Recipe: change a HogQL table definition

1. Read [posthog/hogql/database/schema/AGENTS.md](../../posthog/hogql/database/schema/AGENTS.md).
2. Edit the table module in [posthog/hogql/database/schema/](../../posthog/hogql/database/schema/).
3. Add a ClickHouse migration in [posthog/clickhouse/migrations/](../../posthog/clickhouse/migrations/) if the physical table changes.
4. Run the database tests in `posthog/hogql/database/test/`.

## Pitfalls

| Pitfall                                                   | Fix                                                                   |
| --------------------------------------------------------- | --------------------------------------------------------------------- |
| Hand-editing [posthog/schema.py](../../posthog/schema.py) | Change TypeScript, run `hogli build:schema`.                          |
| `Workload.DEFAULT` at a new call site                     | Pass an explicit workload.                                            |
| No `team_id` on a single-team query                       | Pass `team_id` to `sync_execute`.                                     |
| f-string SQL                                              | Build SQL through the AST and printers. Semgrep forbids f-string SQL. |
| Slow `JSONExtract` over properties                        | Read the skill `optimizing-clickhouse-and-hogql-queries`.             |
| Querying person tables with ORM or raw SQL                | Use personhog for identity, `ActorsQueryRunner` for properties.       |
| Editing a landed ClickHouse migration                     | Add a new numbered migration.                                         |
| Adding a product runner outside `backend/hogql_queries/`  | Keep it in the designated wiring location.                            |

## Skills

| Skill                                     | Use it when                                                         |
| ----------------------------------------- | ------------------------------------------------------------------- |
| `writing-clickhouse-queries`              | Writing or reviewing a ClickHouse call site; choosing a `Workload`. |
| `optimizing-clickhouse-and-hogql-queries` | A query is too slow or times out.                                   |
| `clickhouse-migrations`                   | Creating or modifying a ClickHouse migration.                       |

## Verify

```bash
hogli build:schema
hogli test posthog/hogql/parser.py
hogli test posthog/hogql_queries/query_runner.py
hogli test posthog/hogql/database/test/
```

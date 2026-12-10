# Services and ingestion

Audience: AI coding agents that change services or ingestion.
This is the Hoggium fork of `posthog-foss`.
`ee/` does not exist.
`EE_AVAILABLE=False` in this repo.
Follow `rust/AGENTS.md` and `posthog/temporal/AGENTS.md`.
Read the skill `building-on-capture-v1` before you change capture.
Read the skill `adding-personhog-rpc` before you add a PersonHog RPC.
Read the skill `reviewing-personhog-protocol` before you change the PersonHog protocol.

## Rust workspace

| Fact                    | Value                                            |
| ----------------------- | ------------------------------------------------ |
| Workspace root          | `rust/Cargo.toml`                                |
| Workspace members       | 85                                               |
| Docker build            | `rust/Dockerfile` takes `ARG BIN`                |
| Image source of truth   | `.github/rust-images.yml` (31 entries)           |
| Local runner            | `bin/start-rust-service <name>`                  |
| CI affected-crate rules | `rust/affected-services/determinator-rules.toml` |

Follow these rules:

- Build one image per binary.
- Add a new image entry to `.github/rust-images.yml`.
- Add a `case` block for a new local service in `bin/start-rust-service`.
- An unknown service name exits with an error.
- Do not build a Rust image in a PR without a `smoke_test:<image>` label.
- `rust/AGENTS.md` requires `Arc<str>` for dynamic metrics label values.
- Never use `String` or `.to_string()` for a dynamic label value.
- Call `common_dns::oob_domains::check_oob_domain` before you dial a customer-supplied host.
- Edit `posthog/security/crosslang/oob_domains.json` first and the Rust mirror second.

Run a local service:

```sh
bin/start-rust-service <name>
```

Run crate tests:

```sh
cd rust && cargo test -p <crate>
```

## Rust deployables

Ports are local dev ports.

| Binary                    | Crate                          | Port             | Role                                       |
| ------------------------- | ------------------------------ | ---------------- | ------------------------------------------ |
| `capture`                 | `rust/capture`                 | 3307             | Events intake, mode `events`               |
| `capture-replay`          | `rust/capture`                 | 3306             | Recordings intake, mode `recordings`       |
| `capture-ai`              | `rust/capture`                 | 3309             | AI events intake, mode `ai`                |
| `capture-import`          | `rust/capture`                 | n/a              | Bulk import intake, mode `import`          |
| `capture-logs`            | `rust/capture-logs`            | 4320             | OTLP logs, management 3304                 |
| `capture-apm-metrics`     | `rust/capture-logs`            | 4321             | Metrics, `/i/v1/metrics`, Prometheus write |
| `feature-flags`           | `rust/feature-flags`           | 3001             | `/flags`, `/decide`, local evaluation      |
| `warm-flags-cache`        | `rust/feature-flags`           | n/a              | Extra binary, cache warmup                 |
| `flags-cache-builder`     | `rust/feature-flags`           | n/a              | Extra binary, cache build                  |
| `flags-consumer`          | `rust/feature-flags`           | n/a              | Flags invalidation consumer                |
| `cohort-event-shuffler`   | `rust/feature-flags`           | 3310             | Realtime cohorts                           |
| `cohort-stream-processor` | `rust/feature-flags`           | 3311             | Realtime cohorts                           |
| `cohort-seeder`           | `rust/feature-flags`           | n/a              | Realtime cohorts                           |
| `cymbal`                  | `rust/cymbal`                  | 3302, gRPC 50061 | Symbolication, three modes                 |
| `property-defs-rs`        | `rust/property-defs-rs`        | n/a              | Event and property definitions             |
| `property-vals-rs`        | `rust/property-vals-rs`        | 3303             | Property values                            |
| `embedding-worker`        | `rust/embedding-worker`        | 3305             | Document embeddings                        |
| `batch-import-worker`     | `rust/batch-import-worker`     | 3301             | Bulk imports                               |
| `kafka-deduplicator`      | `rust/kafka-deduplicator`      | n/a              | PoC deduplication                          |
| `ingestion-consumer`      | `rust/ingestion-consumer`      | n/a              | Kafka to Node gRPC feed                    |
| `logs-ingestion`          | `rust/logs-ingestion`          | n/a              | Logs consumer, image `logs-ingestion-rust` |
| `ingestion-control-plane` | `rust/ingestion-control-plane` | n/a              | Internal lag-analysis web tool             |
| `kafka-assigner`          | `rust/kafka-assigner`          | n/a              | Kafka assignment                           |
| `hypercache-server`       | `rust/hypercache-server`       | 3002             | `/surveys`, `/array/*`                     |
| `usage-ingestion`         | `rust/usage-ingestion`         | 7143, 7144       | Usage ingestion                            |
| `replay-anonymizer`       | `rust/replay-anonymizer`       | n/a              | Replay anonymization                       |
| `replay-core-v4` family   | `rust/ai-research/`            | n/a              | Replay research                            |
| `replay-recorder-v4`      | `rust/ai-research/`            | n/a              | Replay recording                           |
| `pgcollector`             | `rust/pgcollector`             | n/a              | Postgres telemetry                         |
| `pgapi`                   | `rust/pgapi`                   | n/a              | Postgres telemetry API                     |

Follow these facts:

- `capture` modes are `events | recordings | ai | import` (`rust/capture/src/config.rs`).
- `capture-logs` serves `/v1/logs` and `/i/v1/logs`.
- `capture-logs` produces to `logs_ingestion` and `metrics_ingestion`.
- `feature-flags` reads Postgres via `READ_DATABASE_URL` and `WRITE_DATABASE_URL`.
- `feature-flags` uses Redis database 1 via `FLAGS_REDIS_URL`.
- `flags-consumer` reads the `flags_read_store` database.
- `cymbal` modes come from `CYMBAL_MODE`: `processing`, `resolution`, `notifications`.
- `cymbal` notifications mode starts workflows on `ERROR_TRACKING_LIFECYCLE_TASK_QUEUE`.
- `property-defs-rs` has known data-quality issues and may be decommissioned.
- `kafka-deduplicator` is a PoC, not a production service.
- `ingestion-consumer` feeds Node ingestion workers over gRPC streams (`WorkerIngest`).
- `hypercache-server` serves `/surveys` and `/array/*`.

Library-only crates (no image):

- `rust/common/*`
- `rust/hogql/parser`
- `rust/deltalite/{core,python}`
- `*-proto` crates
- `personhog-{common,coordination,stateright,test-harness}`

## Rust-owned SQL migrations

Rust services own their SQL migrations.
Django migrations do not own these schemas.

| Migration directory                   | Runner wrapper                   |
| ------------------------------------- | -------------------------------- |
| `rust/persons_migrations/`            | `bin/migrate-persons`            |
| `rust/persons_migrations_hobby/`      | hobby variant                    |
| `rust/behavioral_cohorts_migrations/` | `bin/migrate-behavioral-cohorts` |
| `rust/cyclotron-node_migrations/`     | `bin/migrate-cyclotron-node`     |
| `rust/flags_read_store_migrations/`   | `bin/migrate-flags-read-store`   |

Follow these rules:

- Run all migrations with `rust/bin/migrate-entry all`.
- Use the image `rust/Dockerfile.sqlx-migrate` for migrations.
- `rust/bin/deploy-requirements-check` reads `/app/schema-requirements.json`.
- The deploy gate fails when a requirement is missing.
- Never put these schemas in a Django migration.

Run migrations:

```sh
rust/bin/migrate-entry all
```

## Node services

There is no `plugin-server/` directory.
Everything lives in `nodejs/`.
Package name: `@hoggium/nodejs`.

| Fact           | Value                                              |
| -------------- | -------------------------------------------------- |
| Entry          | `nodejs/src/index.ts` (mode switch at lines 38-95) |
| Build target   | `dist/index.js`                                    |
| Start script   | `bin/posthog-node`                                 |
| Server classes | `nodejs/src/servers/`                              |
| Shared base    | `NodeServer`                                       |

### Plugin server modes

| `PLUGIN_SERVER_MODE`                           | Server class                                            | Port |
| ---------------------------------------------- | ------------------------------------------------------- | ---- |
| `ingestion-v2-combined` (alias `ingestion-v2`) | `IngestionGeneralServer`                                | 6739 |
| `ingestion-api`                                | `IngestionApiServer` (gRPC target of the Rust consumer) | n/a  |
| `recordings-blob-ingestion-v2`                 | `IngestionSessionReplayServer`                          | 6740 |
| `recording-api`                                | `RecordingApiServer`                                    | 6741 |
| `ingestion-errortracking`                      | `ErrorTrackingServer`                                   | 6742 |
| `ingestion-logs`                               | `IngestionLogsServer`                                   | 6743 |
| `ingestion-metrics`                            | `IngestionMetricsServer`                                | 6744 |
| `ingestion-traces`                             | `IngestionTracesServer`                                 | 6745 |
| `push-api`                                     | `PushApiServer`                                         | 6746 |
| default / CDP / local                          | `PluginServer`                                          | 6738 |

Follow these facts:

- Also present: ML-mirror, image-scrub, image-fetch, and retry servers for replay and `ai_research_v4`.
- CDP code lives in `nodejs/src/cdp/`.
- Push subscriptions live in `nodejs/src/messaging/push-subscriptions/`.
- The recording rasterizer is a Node Temporal worker.
- `bin/temporal-recording-rasterizer-worker` starts it.
- Its queue is `rasterization-task-queue`.
- Node talks to Kafka, ClickHouse (`@clickhouse/client`), Postgres, Redis/Valkey, S3/SeaweedFS, PersonHog (`nodejs/src/common/personhog/`), and Temporal (`nodejs/src/common/temporal/`).

### Node test databases

Tests use dedicated test databases.
Tests never use dev databases.

| Store                         | Test database                           | Dev database (never used by tests) |
| ----------------------------- | --------------------------------------- | ---------------------------------- |
| Postgres (common)             | `test_posthog`                          | `posthog`                          |
| Postgres (persons)            | `test_persons`                          | `posthog_persons`                  |
| Postgres (behavioral cohorts) | `test_behavioral_cohorts`               | `behavioral_cohorts`               |
| Postgres (cyclotron)          | `test_cyclotron`, `test_cyclotron_node` | `cyclotron`                        |
| ClickHouse                    | `posthog_test`                          | `default`                          |

`NODE_ENV=test` is forced by `jest.setup-env.ts`.
Destructive helpers refuse a database without `test` in its name.
See `tests/helpers/database-guard.ts`.

Set up test databases first:

```sh
pnpm --filter=@hoggium/nodejs setup:test
```

Then run tests:

```sh
cd nodejs
pnpm test
pnpm jest tests/path/to.test.ts
```

## Capture

Capture has two APIs.
Legacy v0 stays supported for old SDKs.
New senders use v1.

### Legacy v0 routes

All of these are served by `rust/capture/src/router.rs` through `v0_endpoint::event`.

| Route                     | Mode                 |
| ------------------------- | -------------------- |
| `/batch`                  | events               |
| `/i/v0/e`                 | events               |
| `/e`                      | events               |
| `/capture`                | events               |
| `/track`                  | events               |
| `/engage`                 | events               |
| `/i/v0/*`                 | events               |
| `/i/v0/ai`                | AI mode only         |
| `/i/v0/ai/batch`          | AI mode only         |
| `/i/v0/ai/otel`           | AI mode only         |
| `/i/v0/ai/otel/v1/traces` | AI mode only         |
| `/s`                      | recordings mode only |
| `/test/black_hole`        | test only            |

Legacy rules:

- The token travels in the URL or body.
- Legacy capture reads settings from `$` properties.
- `capture_internal` is a `properties` key in legacy capture.

### Capture v1 routes

| Route                    | Modes              | Events              |
| ------------------------ | ------------------ | ------------------- |
| `/i/v1/analytics/events` | `Events`, `Import` | Analytics events    |
| `/i/v1/ai/events`        | `Ai` only          | `$ai_*` events only |

`rust/capture/src/v1/README.md` is the contract.
Read the skill `building-on-capture-v1` first.

v1 rules:

- Send `Authorization: Bearer <token>`.
- Send required headers: `PostHog-Sdk-Info`, `PostHog-Attempt`, `PostHog-Request-Id`, `PostHog-Request-Timestamp`, `User-Agent`.
- Use standard compression only: `gzip`, `deflate`, `br`, `zstd`.
- Send `event`, `uuid`, `distinct_id`, and `timestamp` as JSON strings.
- Give every event its own UUID.
- On retry, resend only events with result `retry`.
- Keep the same `uuid`, `PostHog-Request-Id`, and `created_at` on retry.
- Increment `PostHog-Attempt` by one on retry.
- Send a new `PostHog-Request-Timestamp` on retry.
- Set `PostHog-Sdk-Info` to `<sender>/<version>`.
- The AI endpoint drops every non-`$ai_*` event with `misrouted_event`.
- Send `$mcp_*` events to the analytics endpoint.
- Never produce to ingestion Kafka topics directly.
- Capture owns quotas, restrictions, deduplication, and routing.

Per-event results:

| Result    | Meaning                         |
| --------- | ------------------------------- |
| `ok`      | Stored                          |
| `drop`    | Dropped with a `details` reason |
| `warning` | Stored with a warning           |
| `retry`   | Sender must resend              |

Status codes:

- 400, 401, 402, 404, 413, 415 for the request.
- 408 and 5xx with `Retry-After`.
- Never 429.
- Rate limits are per-event, not per-request.
- 402 means quota leaves nothing to store.

### Options versus properties

Settings go in `options`.
Event data goes in `properties`.
Read the skill `building-on-capture-v1` for the full rule.

| Add an   | When                                                      |
| -------- | --------------------------------------------------------- |
| Option   | Capture must read, act on, or change the value            |
| Property | Only ingestion or later services read or change the value |

Known legacy option keys:

- `process_person_profile`
- `cookieless_mode`
- `disable_skew_correction`
- `product_tour_id`
- `session_id`, `window_id` (event fields, not `$` properties)

Follow these rules:

- Never set `$process_person_profile`, `$cookieless_mode`, `$ignore_sent_at`, or `$product_tour_id` as properties in a v1 sender.
- Capture validates each known option.
- Capture publishes options in the outer Kafka message, beside the event.
- Every consumer checks `options` on every message.
- Ingestion writes the matching `$` property.
- Node ingestion does this in `CAPTURE_OPTION_OVERRIDES`.
- Livestream does it in `applyCaptureOptions`.
- Re-producing a capture message must preserve the outer `options` field.
- A new option needs the ingestion team and SDK owners to agree.
- Do not add an option without that agreement.

### Internal senders

| Sender             | Helper                                                                         |
| ------------------ | ------------------------------------------------------------------------------ |
| Django (analytics) | `capture_internal`, `capture_batch_internal` in `posthog/api/capture.py`       |
| Django (AI)        | `capture_ai_internal`, `capture_batch_ai_internal` in `posthog/api/capture.py` |
| Node               | `nodejs/src/messaging/push-subscriptions/push-capture.ts`                      |
| Rust               | `rust/batch-import-worker/src/emit/capture.rs`                                 |

Set `"capture_internal": true` on the v1 batch, not in `properties`.
Capture then records `127.0.0.1` as the IP.

### Capture rules for every change

- No panic on a request path.
- No `unwrap()`, `expect()`, or unchecked index on request data.
- No new store or external system.
- Capture depends on Kafka and Redis, plus S3 for AI blobs and the fallback sink.
- A new call on the request path needs a timeout.
- State a choice between failing open and failing closed.
- Keep metric label values in a small fixed set.
- Never use a token, team id, distinct id, or event name as a label value.
- Keep per-event failures as per-event results.
- Add a new `details` value as a constant in `analytics/constants.rs`.

## Kafka outputs

Capture produces to these topics.
`rust/capture/src/config.rs` holds the list.

| Topic                                    | Lane                |
| ---------------------------------------- | ------------------- |
| `events_plugin_ingestion`                | Analytics main      |
| `events_plugin_ingestion_overflow`       | Analytics overflow  |
| `events_plugin_ingestion_historical`     | Historical backfill |
| `events_plugin_ingestion_ai`             | AI lane             |
| `session_recording_snapshot_item_events` | Session replay main |
| `ingestion-errortracking-main`           | Exceptions          |
| `clickhouse_ingestion_warnings`          | Ingestion warnings  |

Local topic bootstrap:

| Fact           | Value                                                         |
| -------------- | ------------------------------------------------------------- |
| Topic list     | `docker/kafka/topics.txt` (56 topics)                         |
| Init script    | `docker/kafka/init-topics.sh`                                 |
| Invariant test | `posthog/test/repo_invariants/test_kafka_topics_bootstrap.py` |

Other pre-created topics:

- `events_dead_letter_queue`
- `events_plugin_ingestion_dlq`
- `cdp_intake_*`
- `cdp_events_dlq`
- `log_entries`
- `plugin_log_entries`
- `flags_cache_invalidation`
- `cohort_membership_changed`

Run the invariant test after you change `topics.txt`:

```sh
pytest posthog/test/repo_invariants/test_kafka_topics_bootstrap.py
```

## Ingestion pipeline

```text
SDK -> capture (Rust) -> Kafka events_plugin_ingestion[_ai|_overflow|_historical]
     -> ingestion-consumer (Rust, per-key ordering) -> gRPC WorkerIngest
     -> Node IngestionApiServer -> nodejs/src/ingestion framework (steps, chunk, gather, retry)
     -> ClickHouse Kafka tables (clickhouse_events_json, clickhouse_ai_events_json, ...)
     -> Postgres / PersonHog (persons, distinct IDs)

session recordings: /s -> capture (Recordings) -> session_recording_snapshot_item_events
     -> IngestionSessionReplayServer -> object storage (SeaweedFS) + ClickHouse
logs: /i/v1/logs -> capture-logs -> logs_ingestion -> IngestionLogsServer -> log_entries
traces: /i/v1/traces -> capture-logs -> IngestionTracesServer
metrics: /i/v1/metrics -> capture-apm-metrics -> metrics_ingestion -> IngestionMetricsServer
errors: capture -> ingestion-errortracking-main -> ErrorTrackingServer -> cymbal (symbols)
```

| Artifact       | Location                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------- |
| Framework      | `nodejs/src/ingestion/framework/` (`step-pipeline.ts`, `builders/`, `retry.ts`, `timeout-barrier-pipeline.ts`) |
| Framework docs | `nodejs/src/ingestion/framework/docs/` (13 doc-tests)                                                          |
| Pipelines      | `nodejs/src/ingestion/pipelines/{analytics,ai,errortracking,sessionreplay,metrics,heatmaps,clientwarnings}`    |
| Consumer       | `nodejs/src/ingestion/ingestion-consumer.ts`                                                                   |
| Config         | `nodejs/src/ingestion/config.ts` (`INGESTION_CONSUMER_CONSUME_TOPIC`, `..._DLQ_TOPIC`, `..._OVERFLOW_TOPIC`)   |
| Message parse  | `nodejs/src/ingestion/common/steps/event-preprocessing/parse-kafka-message.ts` (`CAPTURE_OPTION_OVERRIDES`)    |
| Boundary check | `nodejs/bin/check-ingestion-boundaries.mjs`                                                                    |

Run the boundary check:

```sh
cd nodejs && pnpm check:boundaries
```

### Lanes summary

| Lane     | Entry              | Consumer                       | Store                     |
| -------- | ------------------ | ------------------------------ | ------------------------- |
| Sessions | `/s`               | `IngestionSessionReplayServer` | SeaweedFS + ClickHouse    |
| Logs     | `/i/v1/logs`       | `IngestionLogsServer`          | `log_entries`             |
| Traces   | `/i/v1/traces`     | `IngestionTracesServer`        | Traces tables             |
| Metrics  | `/i/v1/metrics`    | `IngestionMetricsServer`       | Metrics tables            |
| Errors   | capture exceptions | `ErrorTrackingServer`          | Error tables, then cymbal |

Livestream is a Go service.
Entry: `livestream/main.go` (Echo).
`livestream/events/kafka.go` applies capture `options`.
It reads capture topics for real-time stats.

## PersonHog

PersonHog owns person and distinct ID state in Postgres.
Clients talk to the router over gRPC.
Read the skill `adding-personhog-rpc` before you add an RPC.
Read the skill `reviewing-personhog-protocol` before you change the protocol.

| Artifact              | Location                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------- |
| Protos                | `proto/personhog/{types,service,replica,leader,identity,lifecycle}/v1/`                  |
| Codegen config        | `proto/buf.yaml`                                                                         |
| Rust crate            | `rust/personhog-proto`                                                                   |
| Node stubs            | `nodejs/src/common/generated/personhog`                                                  |
| Python settings       | `posthog/settings/personhog.py` (`PERSONHOG_ADDR`, `PERSONHOG_LIFECYCLE_ADDR`, timeouts) |
| Python routed helpers | `posthog/models/person/util.py`                                                          |
| Node settings         | `PERSONHOG_ADDR`, `PERSONHOG_ENABLED`                                                    |

Regenerate Node stubs:

```sh
cd nodejs && pnpm generate:personhog-proto
```

### Services and ports

| Service                   | Port  | Role                                         |
| ------------------------- | ----- | -------------------------------------------- |
| `personhog-replica`       | 50051 | Reads from Postgres persons                  |
| `personhog-router`        | 50052 | Entry for all clients                        |
| `personhog-leader`        | 50053 | Strong reads and writes                      |
| `personhog-router-leader` | 50054 | Same router binary, `ROUTER_MODE=leader`     |
| `personhog-identity`      | 50055 | Identity API                                 |
| `personhog-writer`        | n/a   | Drains Kafka, idempotent upserts to Postgres |
| `personhog-publisher`     | n/a   | Drains publish outbox to Kafka               |

Also present:

- `personhog-changelog-relay`
- `personhog-parity-monitor`
- `personhog-test-harness`

etcd seed: `/personhog/config/changelog` maps to topic `personhog_updates` (4 partitions).
Kafka topic `person_state` feeds the leader.
Kafka topic `clickhouse_person_distinct_id` receives publisher output.

### Routing invariants

| Consistency         | Route            |
| ------------------- | ---------------- |
| `EVENTUAL` or unset | Replica          |
| Strong reads        | Partition leader |
| Writes              | Partition leader |

Follow these invariants:

- During handoffs, stash and drain.
- Handoff order: `Freezing -> Draining -> Warming -> Complete`.
- Every leader RPC must be safe under at-least-once delivery.
- Make the RPC convergent or carry operation identity.
- A change to the publish outbox contract lands in the publisher first, in its own PR.
- Land the identity change in a later PR.
- The two deployments have no ordering between them.
- Read "Publish outbox contract" in `rust/personhog-identity/README.md` before you change the outbox.
- Identity-only callers use the identity API.
- Do not read ClickHouse person properties for identity decisions.
- ClickHouse properties are eventual and may be stale.

### Recipe: add a PersonHog RPC

Follow these steps in order.
Conventions: `int64` for IDs, `bytes` for JSON, `optional` for nullables, never reuse field numbers.

1. Add messages in `proto/personhog/types/v1/`.
2. Add the `rpc` to the right service proto.
3. Run `cargo build -p personhog-proto`.
4. Implement the RPC.
   The compiler fails until the trait method exists (`rust/personhog-replica/src/service.rs` or the leader/router handlers).
5. Wire the router in `rust/personhog-router/src/router/routing.rs`.
6. Regenerate Node stubs.
7. Run the index-compatibility validation from the skill `adding-personhog-rpc`.

## Top-level services/

| Service                        | Stack                         | Port       | Role                                                                         |
| ------------------------------ | ----------------------------- | ---------- | ---------------------------------------------------------------------------- |
| `services/mcp`                 | Cloudflare Worker + Hono Node | 8787       | MCP proxy, `/mcp`, Redis per-user state                                      |
| `services/oauth-proxy`         | Cloudflare Worker             | n/a        | OAuth front for US and EU                                                    |
| `services/agent-proxy`         | Hono/Node                     | n/a        | SSE `/v1/runs/:run/stream`, NDJSON `/v1/runs/:run/ingest` over Redis streams |
| `services/credentials-service` | HTTP service                  | n/a        | `POST /v1/secrets/resolve`, JWT-scoped credentials                           |
| `services/page-renderer`       | Browserless Chromium          | 3007, 3008 | Screenshots, seccomp profile                                                 |
| `services/stripe-app`          | Stripe UI extension           | n/a        | Stripe extension                                                             |
| `services/stripe-mock`         | Python (uv)                   | n/a        | Local Stripe mock                                                            |

Follow these facts:

- `services/mcp` proxies `/mcp` to a Hono runtime on k8s.
- `bin/start-mcp-server` starts it locally.
- `services/agent-proxy` uses no Postgres.
- Side effects go through a Django callback.
- `services/credentials-service` has its own migrations and Dockerfile.
- These services are cloud-oriented.
- Reachability from a self-hosted or hobby stack is not verified.
- Do not assume a service runs in hobby mode.

Product services:

| Service                                | Stack | Role                                          |
| -------------------------------------- | ----- | --------------------------------------------- |
| `products/tasks/services/egress-proxy` | Go    | mTLS relay and `/v1/probe` for sandbox egress |

## Dev routing

Caddy routes dev traffic.
Config: `docker-compose.dev.yml` lines 56-180.

| Path                                                            | Target              |
| --------------------------------------------------------------- | ------------------- |
| `/e`, `/batch`, `/capture`, `/i/v0/*`, `/i/v1/analytics/events` | capture             |
| `/i/v0/ai*`, `/i/v1/ai/events`                                  | capture-ai          |
| `/i/v1/logs`, `/i/v1/traces`                                    | capture-logs        |
| `/i/v1/metrics`, Prometheus write                               | capture-apm-metrics |
| `/s`                                                            | replay capture      |
| `/flags*`                                                       | feature-flags       |
| `/public/webhooks`                                              | plugins             |

## Related docs

- [async work](08-async-work.md)
- [backend core](02-backend-core.md)
- [frontend](06-frontend.md)
- [data warehouse](09-data-warehouse.md)
- [dev environment and hogli](10-dev-environment-and-hogli.md)
- [../architecture.md](../architecture.md)

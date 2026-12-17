# Async work

Audience: AI coding agents that add background work.
Hoggium has three async systems.
Pick the right one before you write code.
`posthog/temporal/README.md` and `posthog/temporal/AGENTS.md` are binding for Temporal.
Read the skill `building-dagster-jobs` before you add a Dagster job.

## Three systems at a glance

| System   | Use for                                              | Broker or scheduler             | Entrypoint                               |
| -------- | ---------------------------------------------------- | ------------------------------- | ---------------------------------------- |
| Celery   | Short tasks and cron-style jobs                      | Redis broker, RedBeat scheduler | `posthog/celery.py`                      |
| Temporal | Durable, multi-step orchestrations with a UI history | Temporal service                | `python manage.py start_temporal_worker` |
| Dagster  | Bulk ClickHouse and Postgres maintenance             | Dagster schedules               | `dags/` package                          |

Decision guide:

| Work shape                                         | System                          |
| -------------------------------------------------- | ------------------------------- |
| Short fire-and-forget task                         | Celery                          |
| Cron-style periodic job                            | Celery (`setup_periodic_tasks`) |
| Multi-step flow with retries and a visible history | Temporal                        |
| Long job that must survive worker crashes          | Temporal                        |
| Scheduled bulk ClickHouse cleanup                  | Dagster                         |
| Scheduled bulk Postgres maintenance                | Dagster                         |

Do not use Temporal for a short task.
Do not use Celery for a multi-step durable flow.
Do not use Dagster for product workflows.

## Celery

| Fact               | Value                                                 |
| ------------------ | ----------------------------------------------------- |
| App                | `posthog/celery.py`                                   |
| Broker setting     | `CELERY_BROKER_URL` in `posthog/settings/celery.py`   |
| Queue definitions  | `posthog/celery_queues.py` (`CeleryQueue`, 14 queues) |
| Queue env file     | `bin/celery-queues.env`                               |
| Task autodiscovery | `posthog/tasks/__init__.py` (29 modules)              |
| Periodic tasks     | `posthog/tasks/scheduled.py` (`setup_periodic_tasks`) |
| Local worker       | `bin/start-celery worker`                             |
| Local beat         | `bin/start-celery beat`                               |
| Docker worker      | `bin/docker-worker-celery`                            |

Follow these rules:

- The queue list in `posthog/celery_queues.py` must match `bin/celery-queues.env`.
- Keep both lists in sync when you add a queue.
- `posthog/tasks/__init__.py` eagerly imports all task modules.
- Add every new task module to that import list.
- Keep queue definitions import-light.
- `bin/docker-worker-celery --with-scheduler` runs RedBeat.
- `bin/docker-worker-celery --with-embedded-scheduler` runs RedBeat embedded.
- The app loads `ee.billing`-dependent queues only when `EE_AVAILABLE`.
- `ee/` does not exist in this fork.
- Do not add an `ee` import to a Celery task.

### Capture inside Celery tasks

Use `ph_scoped_capture` for scoped capture in tasks.
Import it from `posthog.ph_client`.

```python
from posthog.ph_client import ph_scoped_capture

with ph_scoped_capture() as capture:
    capture.capture(...)
```

`posthoganalytics` still appears in older task files.
Prefer `ph_scoped_capture` in new code.
Do not add new direct `posthoganalytics` calls in tasks.

Run celery locally:

```sh
bin/start-celery worker
bin/start-celery beat
```

Inspect celery:

```sh
celery -A posthog inspect active
```

### Recipe: add a Celery task

Follow these steps in order.

1. Add the task function in `posthog/tasks/<module>.py`.
2. Add the module to the import list in `posthog/tasks/__init__.py`.
3. Pick a queue from `CeleryQueue`.
4. If the queue does not exist, add it to `posthog/celery_queues.py`.
5. Add the same queue to `bin/celery-queues.env`.
6. For a periodic task, register it in `setup_periodic_tasks` in `posthog/tasks/scheduled.py`.
7. Use `ph_scoped_capture` for capture.
8. Run the task worker and watch it execute.

## Temporal

Temporal powers durable orchestrations.
Examples: batch exports, warehouse syncs, AI agent runs, data modeling, alert evaluation.

| Fact                | Value                                                            |
| ------------------- | ---------------------------------------------------------------- |
| Settings            | `posthog/settings/temporal.py`                                   |
| Host setting        | `TEMPORAL_HOST` (default `temporal`)                             |
| Port setting        | `TEMPORAL_PORT` (7233)                                           |
| Namespace           | `TEMPORAL_NAMESPACE` (default `default`)                         |
| UI                  | `localhost:8081` in DEBUG                                        |
| Worker entrypoint   | `python manage.py start_temporal_worker`                         |
| Worker wrapper      | `bin/temporal-django-worker` (re-sends SIGTERM)                  |
| Worker construction | `posthog/temporal/common/worker.py` (`create_worker`)            |
| Codec server        | `bin/temporal-codec-server` (`posthog/temporal/codec_server.py`) |
| Catalog             | `posthog/temporal/workflow_catalog.py`                           |
| Shutdown            | `posthog/temporal/common/shutdown.py`                            |
| Heartbeat           | `posthog/temporal/common/heartbeat.py` (`Heartbeater`)           |
| Logger              | `posthog/temporal/common/logger.py`                              |

A workflow is a class decorated with `@workflow.defn`.
Its entry method is decorated with `@workflow.run`.
An activity is a function decorated with `@activity.defn`.

Default to a coroutine activity (`async def`).
Use a thread pool only with a strong reason.
Use a process pool only for CPU-bound work.

### Queue collapse rules

Queue names collapse in DEBUG.
Bind by setting name, not by value.

| Setting                               | DEBUG behavior                               | Hobby behavior                                   |
| ------------------------------------- | -------------------------------------------- | ------------------------------------------------ |
| `_set_temporal_task_queue()`          | Every queue becomes `development-task-queue` | Stays separate                                   |
| `_set_isolated_temporal_task_queue()` | Stays separate                               | Collapses under `TEMPORAL_USE_SINGLE_TASK_QUEUE` |
| `RASTERIZATION_TASK_QUEUE`            | Never collapses                              | Never collapses                                  |

Follow these facts:

- About 50 `*_TASK_QUEUE` settings exist.
- Several queues default to `general-purpose-task-queue` until a dedicated fleet exists: `SIGNUP_ENRICHMENT`, `CANVAS_BUILD`, `MESSAGING_IMPORT`, `WIZARD`, `MCPA`.
- `AUTORESEARCH` and `SELF_DRIVING` default to `self-driving-task-queue`.
- `_set_isolated_temporal_task_queue()` is used only by the three alerts-platform queues.
- The rasterizer queue never collapses.
- A Node worker polls it.

### Worker roles and concurrency

| Setting                | Values                               | Meaning              |
| ---------------------- | ------------------------------------ | -------------------- |
| `TEMPORAL_WORKER_ROLE` | `all` \| `workflows` \| `activities` | Worker role split    |
| `ASYNCIFY_MAX_WORKERS` | default 32                           | Pgbouncer multiplier |

Follow these rules:

- A worker can poll only one queue.
- A worker with no workflows on its queue crash-loops.
- The crash message is `At least one activity, Nexus service, or workflow must be specified`.
- Run locally from `bin/mprocs.yaml` with nodemon.
- Set `TEMPORAL_DISABLE_HOT_RELOAD=1` to turn off hot reload.
- Never block the event loop in an asyncio activity.
- Use non-blocking primitives for I/O in asyncio activities.
- Use `asyncio.to_thread` for blocking I/O.
- Use `asyncio.gather` or `asyncio.TaskGroup` for concurrent requests.

### Registration: two sources

Registration merges two sources at startup.
`posthog/management/commands/start_temporal_worker.py` lines 173-286 merge them.

| Source   | Contents                                                                            | Count       |
| -------- | ----------------------------------------------------------------------------------- | ----------- |
| Core     | `_task_queue_specs` in `start_temporal_worker.py`                                   | 13 entries  |
| Products | `TEMPORAL = TemporalRegistration(...)` in `products/<p>/backend/facade/temporal.py` | 45 products |

Products load through `posthog/temporal/common/registration.py` (`load_registrations`, `combined_registration`).

The validator rejects:

- A missing `@workflow.defn` or `@activity.defn`.
- A member owned by another product.
- Duplicate names on one queue.
- An unknown queue setting.
- A non-Interceptor class.
- A `facade/temporal.py` without `TEMPORAL` (stops every worker at startup).

Follow these rules:

- A product `facade/temporal.py` must hold nothing else.
- Bind a queue by setting name, not by value.
- Never signal another product's workflow by literal name.
- Use `facade/temporal_client.py` from ordinary code.
- Use `facade/temporal_workflow.py` from inside a workflow.
- Put inputs and outputs in `facade/contracts.py`.

### Schedules

Core schedules live in `posthog/temporal/schedule.py`.
Products add `schedules=(reconciler,)` to their declaration.
A schedule action always starts a workflow.
Calendar expressions are UTC by default.
Use `time_zone_name` to override.
Set `end_at` with care.
Temporal deletes the schedule after `end_at` passes.

### Timeouts, heartbeats, retries

Every activity must have at least one of `schedule-to-close` and `start-to-close` timeouts.
Prefer `start_to_close_timeout`.
Long activities must heartbeat.
Use `Heartbeater` as a context manager.

Activities retry forever by default.

| Rule                        | Fact                                         |
| --------------------------- | -------------------------------------------- |
| `non_retryable_error_types` | Matches exception class names, not ancestors |
| List every error type       | Set all class names, not a common ancestor   |
| `max_retries` in tests      | Always set it                                |

### Logging rules

Read `posthog/temporal/AGENTS.md` before you log.
Never pass structured fields as keyword arguments to `activity.logger` or `workflow.logger`.
Both are stdlib `LoggerAdapter` instances.
A bad keyword raises `TypeError`.

| Context  | Logger                                        |
| -------- | --------------------------------------------- |
| Activity | Module structlog logger (keyword fields work) |
| Workflow | `workflow.logger` with `extra={...}`          |

Do not switch a workflow to structlog.
`workflow.logger` suppresses duplicate logs during replay.
A structlog logger re-logs every replayed line.
`logger.ainfo` does not work inside workflow code.
The semgrep rule `temporal-logger-no-keyword-fields` blocks bad calls.

Produced logs need `team_id` and a `log_source` branch in `resolve_log_source` (`posthog/temporal/common/logger.py`).
Without both, logs land under `temporal_workflow`.

### Payload limits

Keep workflow payloads small.
The payload cap is about 2MiB.

Follow these rules:

- Pass IDs and S3 keys, not large blobs.
- Do not put a field over 256KB in a payload.
- Fetch large data inside an activity.
- Do not pass a whole model instance when an ID will do.

### Testing Temporal code

| Harness               | Use                     |
| --------------------- | ----------------------- |
| `ActivityEnvironment` | One activity, no worker |
| Real Worker           | End-to-end workflow     |
| No harness            | Pure function           |

Follow these rules:

- Async tests that touch the ORM need `@pytest.mark.django_db(transaction=True)`.
- Do not call `connection.connect()` inside an activity.
- It breaks fast Django tests.
- Use the module-scoped Worker pattern.
- Do not boot the temporal-test-server per test.
- Pin `temporalio.activity` and `temporalio.workflow` to INFO in end-to-end tests.
- Set an `execution_timeout` so a wedged run fails, not hangs.
- Parametrize instead of copy-pasting a test.

Run Temporal tests:

```sh
pytest posthog/temporal/path/to/your_test.py
python manage.py start_temporal_worker --task-queue development-task-queue
python manage.py execute_temporal_workflow "<name>" '{json}'
```

### Recipe: add a product workflow

Follow these steps in order.

1. Write code in `products/<p>/backend/temporal/`.
2. Export `WORKFLOWS` and `ACTIVITIES` lists.
3. Create or edit `backend/facade/temporal.py`.
4. Declare `QueueBinding(queue_setting="<NAME>_TASK_QUEUE", workflows=..., activities=...)`.
5. Use the setting name, not its value.
6. Need a new queue?
   Add `X_TASK_QUEUE = _set_temporal_task_queue("x-task-queue")` in `posthog/settings/temporal.py`.
7. Start it from elsewhere through `facade/temporal_client.py` or `facade/temporal_workflow.py`.
8. Put inputs and outputs in `facade/contracts.py`.
9. Add a CD trigger step in `.github/workflows/container-images-cd.yml`.
   Without it, the fleet stays pinned to its seed image.
10. Test with `validate_registration`.
11. Try it with `python manage.py execute_temporal_workflow "<name>" '{json}'`.

Core workflows go into `_task_queue_specs` instead.
Their module paths go into that fleet's change filter.

### Recipe: add a queue

Follow these steps in order.

1. Add `X_TASK_QUEUE = _set_temporal_task_queue("x-task-queue")` in `posthog/settings/temporal.py`.
2. Bind the workflows and activities in `facade/temporal.py` by setting name.
3. Ensure a worker polls the queue.
   A workflow on a queue with no poller sits `Running` forever with no error.
4. If the queue needs its own fleet, add the fleet step in `.github/workflows/container-images-cd.yml`.
5. Run `validate_registration`.
6. Run a real workflow on the queue.
   Do not trust a Healthy fleet status alone.
   Fleets can show Healthy in ArgoCD while they crash-loop.
   Probes are disabled for them.

### Recipe: add a schedule

Follow these steps in order.

1. Declare the reconciler in the product `facade/temporal.py` with `schedules=(reconciler,)`.
2. Build the schedule with `posthog.temporal.common.schedule.a_create_schedule`.
3. Set the spec (`intervals` or `calendars`), state, and policy.
4. Set `jitter` when many schedules share a spec.
5. Prefer no `end_at`.
   Temporal deletes the schedule after `end_at`.
6. Test that the schedule starts the workflow at the expected interval.

## Dagster

| Fact           | Value                              |
| -------------- | ---------------------------------- |
| Package        | `dags/`                            |
| Core modules   | `posthog/dags/*.py` (28 modules)   |
| Shared helpers | `posthog/dags/common/`             |
| Settings       | `posthog/settings/dagster.py`      |
| Local process  | `dagster` in `bin/mprocs.yaml:245` |

Use Dagster for scheduled bulk work.
Examples: sessions, deletes, ClickHouse cleanup, materialized columns.

Shared helpers:

| Helper                    | Use                    |
| ------------------------- | ---------------------- |
| `bounded_batches`         | Bound batch size       |
| `run_in_processes`        | Process-pool execution |
| `skip_if_already_running` | Skip a duplicate run   |
| `dagster_tags`            | Standard tags          |

Every op execution costs credits.
Keep ops few and batched.
Read the skill `building-dagster-jobs` before you add a job, op, asset, schedule, or sensor.

## Pitfalls

| Pitfall                                         | Fix                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| Queue without a poller                          | Workflow sits `Running` forever with no error                                        |
| Worker with no work                             | Crash-loops on `At least one activity, Nexus service, or workflow must be specified` |
| Fleet shows Healthy in ArgoCD                   | Verify by a real run; probes are disabled                                            |
| Payload over about 2MiB                         | Pass IDs or S3 keys; keep fields under 256KB                                         |
| `non_retryable_error_types` with a parent class | List every class name; ancestors do not match                                        |
| `logger.ainfo` in workflow code                 | Use `workflow.logger` with `extra={...}`                                             |
| Structured kwargs to `workflow.logger`          | Pass fields via `extra={...}`                                                        |
| `connection.connect()` in an activity           | Breaks fast Django tests                                                             |
| Produced log without `team_id`                  | Add `team_id` and a `log_source` branch                                              |
| Celery queue added in one list only             | Sync `celery_queues.py` and `bin/celery-queues.env`                                  |
| Task module not imported                        | Add it to `posthog/tasks/__init__.py`                                                |
| New `facade/temporal.py` without `TEMPORAL`     | Validator stops every worker at startup                                              |

## Related docs

- [services and ingestion](07-services-and-ingestion.md)
- [backend core](02-backend-core.md)
- [products and isolation](03-products-and-isolation.md)
- [data warehouse](09-data-warehouse.md)
- [../architecture.md](../architecture.md)

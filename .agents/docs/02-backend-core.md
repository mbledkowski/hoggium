# Backend core

This document explains the core Django monolith in `posthog/`: settings, the lazy API router, request lifecycle, models, Team extensions, fail-closed `team_id` scoping, transactions, migrations, activity logging, system checks, admin boundaries, and person data routing.
Read [../architecture.md](../architecture.md) for binding architecture rules.
Read [03-products-and-isolation.md](03-products-and-isolation.md) for product slices and [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md) for viewset scopes and OpenAPI generation.

## Settings package (`posthog/settings/`)

`posthog/settings/` holds 49 Python modules (snapshot `2026-12-08`).
[posthog/settings/**init**.py](../../posthog/settings/__init__.py) star-imports them in a fixed dependency order (`# isort: skip_file`):

1. `overrides` first (`from posthog.settings.overrides import *`) so local or deployment overrides load first.
2. `logs`, `base_variables` (`BASE_DIR`, `DEBUG`, `TEST`, `SITE_URL`, `CLOUD_DEPLOYMENT`), and `canvas`.
3. Core infrastructure modules: `access`, `activity_log`, `batch_exports`, `celery`, `cohorts`, `kafka`, `data_stores`, `dagster`, `demo`, `dynamic_settings`, `experiments`, `ingestion`, `feature_flags`, `geoip`, `metrics`, `schedules`, `shell_plus`, `service_requirements`, `statsd`, `object_storage`, `temporal`.
4. `web` (1,732 lines: apps, middleware, templates, DRF, OpenAPI, auth, CSP).
5. Remaining domain modules: `web_bot_auth`, `mobile_app_links`, `data_warehouse`, `managed_migrations`, `nextgensquash`, `session_replay`, `session_replay_v2`, `signals`, `integrations`, `payments`, `personhog`, `security_hub`, `ses`, `streamlit_apps`, `email`, `exports`.
6. Fork-level constants, including `EE_AVAILABLE: bool = False`.

Key rule: do not add new keys to `posthog/settings/dynamic_settings.py` (`[lint: no-new-instance-settings]`).
Read [12-security-and-config.md](12-security-and-config.md) for where static config, secrets, and runtime toggles belong.

### Apps and middleware (`posthog/settings/web.py`)

[posthog/settings/web.py](../../posthog/settings/web.py) wires the Django application registry and HTTP middleware stack:

- **`PRODUCTS_APPS`** (`web.py:46-142`): 95 entries.
  94 entries are product `AppConfig` classes (`products.<name>.backend.apps.*`), and 1 is `posthog.retired_legal_documents.apps.LegalDocumentsConfig`.
  `hogli product:bootstrap` appends new products here automatically.
- **`INSTALLED_APPS`** (`web.py:146-183`): 24 base entries plus `*PRODUCTS_APPS`.
  Notable substitutions and dynamic additions:
  - Uses `django.contrib.admin.apps.SimpleAdminConfig` instead of `django.contrib.admin` to keep `autodiscover_modules("admin")` out of `django.setup()`.
  - Uses `posthog.session` instead of `django.contrib.sessions` on the same `django_session` table.
  - Appends `django_linear_migrations` only when `DEBUG` is true.
  - Appends `products.access_control.backend.ee_label.apps.EeLabelConfig` when `ee.apps` cannot be imported (always true in Hoggium), giving the historical `ee` Django app label an installed owner and FOSS migrations.
- **`MIDDLEWARE`** (`web.py:189-267`): 51 unconditional entries plus `posthog.middleware.UnversionedStaticPathMiddleware` when `derive_run_mode(CLOUD_DEPLOYMENT, DEBUG).is_hobby` is true.
  `ROOT_URLCONF = "posthog.urls"`, and `DATA_UPLOAD_MAX_MEMORY_SIZE = 20971520` (20 MB).

Middleware order is load-bearing.
Do not reorder entries without verifying these invariants:

| Position invariant                                                                         | Why it matters                                                                                                                                                 |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AfterResponseMiddleware`, `ClientBuildSkewMiddleware`, `CliNoticeMiddleware` near the top | Must sit outside every middleware that returns early (IP allowlist, CSRF, auth) so deferred work, build-skew metrics, and CLI notices cover early refusals too |
| `ManagedProxyClientIPMiddleware` before `per_request_logging_context_middleware`           | Sets the trusted client IP before the first request-path IP reader                                                                                             |
| `healthcheck_middleware` above sessions, auth, and DB middleware                           | Health checks must not depend on services they report on                                                                                                       |
| `UnversionedStaticPathMiddleware` immediately before `WhiteNoiseMiddleware`                | Rewrites paths before WhiteNoise resolves static files                                                                                                         |
| `OAuthCorsPreflightMiddleware` immediately before `CorsMiddleware`                         | Echoes custom headers on OAuth preflights before general CORS runs                                                                                             |
| `CSPMiddleware` and `XFrameOptionsMiddleware` above `MissingStaticFileMiddleware`          | Static 404 responses still carry security headers, and session/user DB queries do not run for missing static files                                             |
| `EnvironmentsRewriteMiddleware` below `CorsMiddleware` and above CSRF/auth                 | Rewrites `/api/environments` to `/api/projects` before routing, CSRF, and auth, while keeping CORS headers                                                     |
| `AdminImpersonationMiddleware` immediately after `AuthenticationMiddleware`                | Downstream middleware (activity logging, structlog) sees the swapped staff user on `/admin/*`                                                                  |
| `AuthorizationSessionMiddleware` after auth                                                | Opens one authorization session per request so `authorization.check()` defaults to the request user                                                            |
| `ActiveOrganizationMiddleware` after `AutoProjectMiddleware`                               | `AutoProjectMiddleware` switches the user into the URL's `/project/<id>` organization first                                                                    |

### Database connections and routers (`posthog/settings/data_stores.py`)

[posthog/settings/data_stores.py](../../posthog/settings/data_stores.py) (1,052 lines) configures Postgres, ClickHouse, Redis/Valkey, and service JWT secrets.

Configured Django `DATABASES` aliases:

| Alias                              | Engine                           | Purpose                                                                                                                                                                                                         |
| ---------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default`                          | `posthog.db_backends.postgresql` | Main Postgres writer (`DATABASE_URL` or `POSTHOG_DB_NAME`)                                                                                                                                                      |
| `replica`                          | `posthog.db_backends.postgresql` | Optional read replica (`POSTHOG_POSTGRES_READ_HOST`)                                                                                                                                                            |
| `default_direct`                   | `posthog.db_backends.postgresql` | Optional PgBouncer-bypass connection for migrations (`POSTHOG_POSTGRES_DIRECT_HOST`), sets `lock_timeout` (`MIGRATE_LOCK_TIMEOUT`, default `20000` ms)                                                          |
| `{db}_db_writer`, `{db}_db_reader` | `posthog.db_backends.failopen`   | Per-product DB connections for every entry in [products/db_routing.yaml](../../products/db_routing.yaml), backed by the circuit breaker in [posthog/db_circuit_breaker.py](../../posthog/db_circuit_breaker.py) |
| `{db}_db_direct`                   | `dj_database_url` default engine | Optional direct migration connection (`PRODUCT_DB_<DB>_DIRECT_URL`) with `lock_timeout` and per-product SSL options                                                                                             |

`DATABASE_ROUTERS` runs in this exact order:

1. **`posthog.product_db_router.ProductDBRouter`** ([posthog/product_db_router.py](../../posthog/product_db_router.py)): inserted at index 0 whenever product DBs are configured.
   Reads [products/db_routing.yaml](../../products/db_routing.yaml) (`stamphog`, `visual_review`, `warehouse_sources_queue`, `ui_customization`).
   Routes writes to `{db}_db_writer`, reads to `{db}_db_reader` (or `{db}_db_writer` under `TEST` so reads see uncommitted transaction state), and migrations only to `{db}_db_writer`/`{db}_db_direct`.
   Blocks relations across different databases.
   In `TEST`, product DBs set `MIGRATE: False` (`run_syncdb=True`) to avoid walking the full core migration graph on every alias.
2. **`posthog.person_db_router.PersonDBRouter`** ([posthog/person_db_router.py](../../posthog/person_db_router.py)): guard router only; adds no `DATABASES` entry.
   Raises `PersonsDBORMBlockedError` when tests activate the ORM block and increments `posthog_persons_orm_access_total` if production code reaches a persons-DB model through the ORM.
3. **`posthog.dbrouter.ReplicaRouter`** ([posthog/dbrouter.py](../../posthog/dbrouter.py)): added only when `POSTHOG_POSTGRES_READ_HOST` is set.
   Routes reads for model class names listed in `READ_REPLICA_OPT_IN` (or `ALL_MODELS_USE_READ_REPLICA`) to `replica`.

## Lazy API shim and startup import budget

Every Python process (web, Celery, Temporal, `manage.py migrate`, `shell`, CI) pays the cost of `django.setup()`.
[posthog/api/**init**.py](../../posthog/api/__init__.py) keeps the entire DRF route surface off that startup path:

- `posthog/api/__init__.py` defines `__getattr__(name)` and imports nothing eagerly.
- If `name` is a real submodule (`importlib.util.find_spec(f"posthog.api.{name}")`), `__getattr__` imports only that submodule cheaply without loading the route aggregator.
- If `name` is a router object (`router`, `routers`, `projects_router`, `organizations_router`, `api_not_found`) or a re-exported view module, `__getattr__` imports [posthog/api/rest_router.py](../../posthog/api/rest_router.py) lazily.
- Because `ROOT_URLCONF` (`posthog/urls.py`) loads on first URL resolution, management commands and workers that never resolve URLs never build the ~200-viewset router.

### Enforced startup budget

[posthog/test/repo_invariants/test_startup_import_budget.py](../../posthog/test/repo_invariants/test_startup_import_budget.py) spawns a clean Python interpreter, runs `django.setup()`, and fails CI if any module in `FORBIDDEN_AT_SETUP` enters `sys.modules`.
Forbidden modules include `posthog.api.rest_router`, `posthog.schema`, `posthog.hogql.query`, `posthog.hogql_queries`, `posthog.api.services.query`, `posthog.api.documentation`, `temporalio`, `dagster`, `dlt`, `pandas`, `pyarrow`, `numpy`, `scipy`, `boto3`, `botocore`, `openai`, `anthropic`, `stripe`, `chdb`, and `infi.clickhouse_orm`.

Rules to keep startup fast (invoke skill `django-startup-time` before editing `AppConfig.ready()` or router imports):

1. Never import `posthog.api.rest_router` or router globals from `AppConfig.ready()`, models, or utility modules.
2. Put signal receivers in dedicated import-light `signal_handlers.py` modules and import those from `AppConfig.ready()` (see [posthog/apps.py](../../posthog/apps.py)).
   Never wire receivers through viewset modules.
3. Import heavy SDKs (`boto3`, `openai`, `pandas`, `temporalio`, `posthog.schema`) inside function bodies or `if TYPE_CHECKING:`.
   Use `posthog.schema_enums` when you only need enum values.
4. Keep `SimpleAdminConfig` and `HoggiumConfig._setup_lazy_admin()` (`LazyAdminRegistry`) intact so `admin.py` modules load only when an admin route is touched.
5. Make sure every Django model is imported from its app's `models/__init__.py` (or `models.py`), because viewset imports no longer register models at setup time.

## Request lifecycle

An API request flows through five ordered stages:

1. **Middleware stack** ([posthog/settings/web.py](../../posthog/settings/web.py)): runs the 51-entry chain (`EnvironmentsRewriteMiddleware`, CSRF/key checks, auth, `AuthorizationSessionMiddleware`, `ActivityLoggingMiddleware`, `AutoProjectMiddleware`, `ActiveOrganizationMiddleware`, `IPRestrictionsMiddleware`).
2. **URL resolution** ([posthog/urls.py](../../posthog/urls.py)):
   - Matches core paths and `*ee_urlpatterns` (always empty).
   - Mounts the DRF router at `path("api/", include(router.urls))` (`urls.py:228`), which triggers the lazy load of [posthog/api/rest_router.py](../../posthog/api/rest_router.py).
   - Mounts plain-Django product routes via `*ProductRootRoutes.collect()` (`urls.py:346`, defined in [posthog/product_urls.py](../../posthog/product_urls.py)).
     Each product's `routes.py` may declare `api_urlpatterns` (mounted at `api/{product}/`) or `webhook_urlpatterns` (mounted at `webhooks/{product}/`).
     Declaring any other `*urlpatterns` attribute raises `ImproperlyConfigured` so routes are never silently dropped.
   - Falls through to the SPA catch-all (`home_with_region_redirect`) at the end.
3. **Router aggregation** ([posthog/api/rest_router.py](../../posthog/api/rest_router.py)):
   - Instantiates `router = DefaultRouterPlusPlus()` (optional trailing slash + nested `NestedRegistryItem`) and `routers = RouterRegistry()`.
   - Core registers `projects_router = routers.add("projects", ...)` and `organizations_router = routers.add("organizations", ...)`, plus core nested endpoints.
   - Product auto-discovery loop (`rest_router.py:634-637`) calls `register_routes(routers)` on every module from `load_product_modules("routes")`.
   - `RouterRegistry.add()` rejects callers under `products.` (`_reject_product_caller` in [posthog/api/routing.py](../../posthog/api/routing.py)), so parent routers stay core-owned and discovery order never matters.
4. **Viewset dispatch and team scope** (`TeamAndOrgViewSetMixin` in [posthog/api/routing.py](../../posthog/api/routing.py)):
   - Almost every viewset inherits `TeamAndOrgViewSetMixin` as its **first** base class.
   - `__init_subclass__` raises if a subclass overrides `get_queryset`, `get_object`, `get_permissions`, or `get_authenticators`.
     Use `safely_get_queryset`, `safely_get_object` (or `read_object`), `permission_classes` (or `dangerously_get_permissions`), and `authentication_classes`.
   - `dispatch()` wraps the entire view call in `try ... finally: reset_current_team_id(token)` so thread reuse in sync Django never leaks a team ContextVar to the next request.
   - `initial()` runs in strict order:
     1. Calls `super().initial()` (authentication, permissions, throttles; permissions typically load and cache `self.team`).
     2. Records request-scope telemetry.
     3. Calls `_parse_path_parameters()` to coerce declared `path_parameters` (`UUID`, `int`, `str`), returning `404` for malformed values only after auth and permission checks pass.
     4. For team/project views, resolves `team_id` from the URL path (not `user.current_team_id`), tags the OpenTelemetry span and `structlog.contextvars` with `team_id`, computes `canonical_team_id = self.team.parent_team_id or team_id` (reusing cached `self.team` via `__dict__`), and calls `set_current_team_id(canonical_team_id, resolved_from_team_id=...)`.
5. **Handler execution**: viewset action calls serializer validation, delegates to a product facade or logic function, and reads/writes Postgres, ClickHouse, PersonHog, Redis, or SeaweedFS.

See [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md) for the default permission chain, scope objects, `@validated_request`, and OpenAPI generation.

## Models layout and Team extensions

Core models live in `posthog/models/`: 71 top-level `.py` modules and 43 subdirectories (40 packages with `__init__.py` plus 3 namespace directories: `dmat_slot_assignments`, `file_system`, `flag_evaluations`).
Product models live under `products/<name>/backend/models.py` or `models/`.

### Do not add domain fields to `Team`

`posthog_team` is read on nearly every request.
Any `ALTER TABLE posthog_team` takes an `ACCESS EXCLUSIVE` lock, queues in-flight traffic behind it, and risks site-wide 5xx errors.
Add a column to `Team` only for core identity (name, tokens, timezone), cross-product settings, or multi-product SDK configuration.

### Team extension pattern

Use a Team extension model for single-product configuration (documented in [posthog/models/team/README.md](../../posthog/models/team/README.md)):

1. Create `Team<Product>Config(models.Model)` under `products/<product>/backend/models/` with `team = models.OneToOneField(Team, on_delete=models.CASCADE, primary_key=True)`.
   Adding the extension runs `CREATE TABLE`, which takes zero locks on `posthog_team`.
2. Put defaults on the Django model fields, not in `defaults=` kwargs at call sites.
3. Read and write the row through `get_or_create_team_extension(team, TeamMyProductConfig)` from `posthog.models.team.extensions`.
   Rows are created lazily on first access; do not add new `team.<product>_config` descriptors on `Team` unless exposing a nested field on the team or project serializer.
4. Make non-Django readers (Rust, Node, raw SQL) use `LEFT JOIN` and `COALESCE` so a missing row evaluates to the field defaults.
5. Call `register_team_extension_signal(Model)` only when defaults depend on state at team-creation time.

## Tenancy, `team_id` scoping, and IDOR checks

Every tenant-data model must carry `team_id`.
[posthog/models/scoping/](../../posthog/models/scoping/README.md) provides fail-closed tenancy enforcement through a ContextVar holding the **canonical** `team_id` (the parent team's ID for child environments, or the team's own ID).
Querying a scoped model without team context raises `TeamScopeError`.

This layer is defense-in-depth, not a replacement for API permission checks: Django's `_base_manager` and raw SQL bypass custom managers.

### Base classes: main DB vs separate product DB

| Aspect                     | `TeamScopedRootMixin`                                                              | `ProductTeamModel`                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Module                     | [posthog/models/scoping/root_mixin.py](../../posthog/models/scoping/root_mixin.py) | [posthog/models/scoping/product_mixin.py](../../posthog/models/scoping/product_mixin.py) |
| Target DB                  | Main Postgres DB (`default`)                                                       | Separate product DB ([products/db_routing.yaml](../../products/db_routing.yaml))         |
| Team column                | Subclass declares `team = models.ForeignKey("posthog.Team", ...)`                  | Inherited `team_id = models.BigIntegerField(db_index=True)` (no cross-DB FK)             |
| Scoped manager             | `objects = TeamScopedManager()`                                                    | `objects = TeamScopedManager()`                                                          |
| Framework / admin manager  | Inherits default Django behavior                                                   | `all_teams = models.Manager()` with `Meta.default_manager_name = "all_teams"`            |
| Canonical `save()` rewrite | Inherited from `RootTeamMixin`                                                     | Rewrites `team_id` via `resolve_effective_team_id()` on insert or `team_id` change       |

### Reading, writing, and escape hatches

- **DRF views**: `TeamAndOrgViewSetMixin.initial()` sets context automatically from the URL team.
  There is no middleware fallback to `user.current_team_id`.
- **Celery, Temporal, management commands**: use `Model.objects.for_team(team_id)`, `with team_scope(team_id):`, or the `@with_team_scope()` Celery decorator.
  All three auto-resolve child IDs to canonical once per call; pass `canonical=True` in loops after pre-resolving with `resolve_effective_team_id()`.
- **Pitfall on creation**: `Model.objects.for_team(team_id).create(...)` and `.get_or_create(...)` still require `team_id=team_id` (or `team=team`) explicitly.
  Queryset filters do not populate row creation kwargs.
- **Two bypass surfaces** (distinct names prevent autocomplete errors):
  - `Model.objects.unscoped()`: queryset method for genuinely cross-team queries inside application code.
  - `Model.all_teams`: plain manager on `ProductTeamModel` for Django internals (`_default_manager`/`_base_manager`), admin, migrations, and management commands.
- **Legacy `RootTeamManager` models in Celery tasks**: semgrep `celery-task-team-scope-audit` flags unscoped ORM calls.
  Mark intentional legacy or cross-team tasks with `@skip_team_scope_audit` from `posthog.scoping_audit` (kept separate from `posthog.models.scoping` to avoid loading Django's app registry at import time).
- **Fetch mode and N+1 protection**: scoped querysets use `FETCH_RELATION_PEERS` in production (batching missing forward FK/O2O loads across a query's rows; `.iterator()` uses `FETCH_ONE`) and `FETCH_RAISE_ON_PEERS` under pytest (raising `FieldFetchBlocked` on multi-row lazy loads).
  Fix test failures with `select_related()`, `prefetch_related()`, or `only()`.

### IDOR coverage enforcement

Run `python .github/scripts/check-idor-model-coverage.py` when adding or changing models.
It checks three invariants:

1. Every team-, org-, or user-scoped model appears in `.semgrep/rules/security/idor-team-scoped-models.yaml`.
2. Every new team-scoped model uses `TeamScopedManager` (legacy unmigrated models are frozen in `posthog/models/scoping/baseline_unmigrated.txt`; `--regenerate-baseline` removes migrated models).
3. Environment-scoped models match the `environment-model-scoped-by-project` semgrep rule.

Classifying a model as unscoped (`LEGITIMATELY_UNSCOPED`) passes CI silently and requires human review (see [../architecture.md](../architecture.md)).

## Transactions and locking

Binding rules live in [../architecture.md](../architecture.md#transactions-and-locking).
Apply these concrete patterns:

- **No `ATOMIC_REQUESTS`**: every query runs in autocommit unless wrapped in `with transaction.atomic():`.
- **Keep atomic blocks narrow**: wrap only the database writes that must commit or roll back together; never wrap a whole view method or include network I/O.
- **Defer side effects**: send emails, call external APIs, publish events, or dispatch Celery tasks after the block or inside `transaction.on_commit(lambda: ...)`.
- **Never lock `Team` or `Organization` rows as mutexes** (`[lint: hot-parent-row-select-for-update]`): Postgres takes `KEY SHARE` locks on parent rows for FK validation, which conflict with `FOR UPDATE` and stall unrelated child inserts.
  Lock a `Team<Product>Config` extension row (created first via `get_or_create_team_extension`), use a unique constraint or conditional `UPDATE`, or use a transaction-scoped advisory lock.
  Lock `Team` or `Organization` only when updating or deleting that exact row, and keep the transaction short.

## Django migrations

Invoke the mandatory skill `django-migrations` before creating a migration or deleting any model, table, column, or product (even without writing a migration file).

### Structure and core rules

- **Numbering**: core migrations in `posthog/migrations/` run up to `1465_remove_async_migration_models.py` (1,369 files as of `2026-12-08`).
  Product apps keep their own `products/<name>/backend/migrations/`.
- **Never delete historical migrations**: `hogli lint:migration-deletions` fails CI on deleted migration files unless explicitly listed in `.github/scripts/migration-deletion-allowlist.txt`.
- **Custom autodetector**: [posthog/management/commands/makemigrations.py](../../posthog/management/commands/makemigrations.py) sets `autodetector = PostHogAutodetector` ([posthog/management/migration_autodetector.py](../../posthog/management/migration_autodetector.py)).
  `PostHogAutodetector` ignores non-DB field attributes (`blank`, `choices`, `editable`, `error_messages`, `help_text`, `limit_choices_to`, `validators`, `verbose_name`) during `AlterField` detection so metadata edits do not emit no-op migrations.
  `default` stays tracked.
  Under `DEBUG`, the command subclasses `django_linear_migrations` to keep `max_migration.txt` updated.
- **Separate-DB dependency rule**: apps routed to separate databases in [products/db_routing.yaml](../../products/db_routing.yaml) must not depend on migrations from another database (`posthog/test/repo_invariants/test_migration_dependencies_share_a_database.py`).

### Safe DDL helpers (`posthog.migration_helpers`)

Import safe operations from [posthog/migration_helpers/**init**.py](../../posthog/migration_helpers/__init__.py):

| Helper                                                                             | Use when                                                                                                        |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `SafeAddIndexConcurrently`, `SafeRemoveIndexConcurrently`                          | Adding or removing a model `Meta.indexes` entry without blocking writes (`atomic = False`, idempotent on retry) |
| `CreateIndexConcurrently`, `DropIndexConcurrently`, `DropFieldIndexesConcurrently` | Raw SQL concurrent index build/drop with `IF NOT EXISTS` / `IF EXISTS`                                          |
| `AddConstraintNotValid`, `ValidateConstraint`                                      | Adding a CHECK or UNIQUE constraint in two non-blocking steps                                                   |
| `AddForeignKeyNotValid`, `ValidateForeignKey`                                      | Adding a FK constraint (especially pointing at a hot table) without blocking table writes                       |
| `deprecate_field`, `untrack_field`                                                 | Retiring a live column across deploys instead of a plain `RemoveField`                                          |
| `DropForeignKey`, `DropColumnConstraints`                                          | Dropping constraints safely during column deprecation                                                           |
| `SafeDropTable`                                                                    | Dropping a retired table in a follow-up deploy after state removal                                              |

### Hot tables and multi-phase changes

- **`HotTableAlterPolicy`** ([posthog/management/migration_analysis/policies.py](../../posthog/management/migration_analysis/policies.py)): blocks unacknowledged DDL (`AddField`, `RemoveField`, `AlterField`, `RenameField`, `AddConstraint`, `AddConstraintNotValid`, `AddForeignKeyNotValid` on the table itself, `DeleteModel`, etc.) targeting `posthog_team`, `posthog_user`, `posthog_organization`, or `posthog_project`.
  Prefer a Team extension model.
  When DDL on a hot table is unavoidable, acknowledge it by adding `<app_label>.<migration_name>` to `posthog/management/migration_analysis/hot_table_acknowledged_migrations.txt`.
- **Retiring a model or product**:
  1. Deploy 1: remove code references and remove the model from Django state with `migrations.SeparateDatabaseAndState(state_operations=[migrations.DeleteModel(...)], database_operations=[])`.
  2. Deploy 2 (later): drop the table with `SafeDropTable`.
- **Moving a model between apps**: use `SeparateDatabaseAndState` in both apps while preserving `db_table`.
- **Risk analysis**: run `python manage.py analyze_migration_risk --fail-on-blocked` locally before pushing.

## Activity logging

Core audit-trail code lives in `posthog/models/activity_logging/` (15 modules).
Invoke skill `adding-activity-logging` before adding or editing activity logging.

Key pieces:

- `ModelActivityMixin` ([posthog/models/activity_logging/model_activity.py](../../posthog/models/activity_logging/model_activity.py)): overrides `save()` to emit `model_activity_signal` ([posthog/models/signals.py](../../posthog/models/signals.py)); set `activity_logging_on_delete = True` to log deletions too.
  Adding the mixin requires no migration.
- `ActivityScope`, `signal_exclusions`, and `log_activity()` in [posthog/models/activity_logging/activity_log.py](../../posthog/models/activity_logging/activity_log.py): declare valid scopes, ignored fields, and manual logging for write paths that bypass `save()` (`QuerySet.update()`, `bulk_create()`).
- Receivers live in `posthog/models/activity_logging/signal_handlers.py` (imported from `HoggiumConfig.ready()`).

## Django system checks (`posthog/checks.py`)

[posthog/checks.py](../../posthog/checks.py) catches deployment misconfigurations at startup (`manage.py check`, `migrate`, `runserver`).

### ID scheme and product rule

Every Hoggium check registers via `@register_check(*check_ids, tags=...)` from `posthog.checks` and follows `CHECK_ID_PATTERN` (`^posthog\.[a-z][a-z0-9_]*\.[EW]\d{3}$`):

- `<area>`: subsystem name for core checks (`oauth`, `storage`, etc.) or exact `<product>` name for product checks (`posthog.<product>.E001`).
- `<level>`: `E` stops `migrate` and `runserver`; `W` prints a warning only.
- `<nnn>`: sequential 3-digit counter starting at `001`; never reuse a retired number.
- Core checks live in `posthog/checks.py` (imported in `HoggiumConfig.ready()`).
- Product checks live in `products/<product>/backend/checks.py` and are imported in that product's `AppConfig.ready()`.
- [posthog/test/repo_invariants/test_system_check_ids.py](../../posthog/test/repo_invariants/test_system_check_ids.py) enforces unique IDs, format, and product prefix matching.

### Registered core checks

| Check ID                     | Guarded condition                                                      |
| ---------------------------- | ---------------------------------------------------------------------- |
| `posthog.oauth.W001`         | OIDC signing key missing                                               |
| `posthog.storage.E001`       | `OBJECT_STORAGE_PUBLIC_ENDPOINT` unusable                              |
| `posthog.encryption.E001`    | `ENCRYPTION_SALT_KEYS` entry is not a 32-byte Fernet key               |
| `posthog.db_router.E001`     | One app routed to more than one database in `products/db_routing.yaml` |
| `posthog.access.W001`        | Invalid IP/CIDR entry in allowed IP blocks                             |
| `posthog.access.W002`        | `TRUSTED_PROXIES` entry is not a single IP address                     |
| `posthog.schedules.W001`     | Unparseable cron string in scheduled task settings                     |
| `posthog.temporal.W001`      | Only one half of `TEMPORAL_CLIENT_CERT` / `TEMPORAL_CLIENT_KEY` set    |
| `posthog.admin_console.W001` | Missing staff group for an admin console gate (`Tags.database`)        |

## Django admin and Hoggium Admin

Binding rules live in [../architecture.md](../architecture.md#django-admin).

- **No custom admin pages, templates, or scripts**: `[lint: no-new-custom-admin-views, no-new-custom-admin-templates]` bans new `get_urls` views, template overrides, admin JS/CSS, and save hooks that trigger workflows.
  Put staff pages, actions, and cross-project tools in Hoggium Admin (`/admin/console/`, see [posthog/admin/console/AGENTS.md](../../posthog/admin/console/AGENTS.md) and skill `extending-the-admin-console`).
- **Prevent unbounded `<select>` dropdowns**: list every new `ForeignKey` or `OneToOneField` on an admin-exposed model in `autocomplete_fields`, `raw_id_fields`, or `readonly_fields` on every admin class and inline that renders it.

## Person and group data access

Never query `posthog_person`, `posthog_persondistinctid`, `posthog_cohortpeople`, `posthog_group`, `posthog_grouptypemapping`, or person override tables through the Django ORM or raw SQL.

- Use the routed helpers in [posthog/models/person/util.py](../../posthog/models/person/util.py) and [posthog/models/group_type_mapping.py](../../posthog/models/group_type_mapping.py) (following `_personhog_routed()` over `get_personhog_client()`).
- PersonHog answers identity questions only (distinct ID resolution, point lookups by person ID or UUID, lifecycle writes).
  Read person properties, search, and list hydration from ClickHouse via HogQL (`persons`, `ActorsQueryRunner`).
- Full PersonHog service architecture, gRPC ports, and RPC recipes live in [07-services-and-ingestion.md](07-services-and-ingestion.md) and [docs/internal/person-data-access.md](../../docs/internal/person-data-access.md).

## Recipes

### Add a new team-scoped model

1. Invoke skill `django-migrations`.
2. Choose the base class:
   - Main DB: inherit `TeamScopedRootMixin` (`posthog.models.scoping.root_mixin`) and declare `team = models.ForeignKey("posthog.Team", on_delete=models.CASCADE)` (use `db_constraint=False` or `AddForeignKeyNotValid` when appropriate).
   - Separate product DB: inherit `ProductTeamModel` (`posthog.models.scoping.product_mixin`) and register the app in [products/db_routing.yaml](../../products/db_routing.yaml).
3. Export the model from the app's `models/__init__.py` so Django registers it without loading viewsets.
4. Add the model to `.semgrep/rules/security/idor-team-scoped-models.yaml` if required and run `python .github/scripts/check-idor-model-coverage.py`.
5. Run `python manage.py makemigrations`, inspect the generated migration, replace blocking DDL with helpers from `posthog.migration_helpers`, and run `python manage.py analyze_migration_risk --fail-on-blocked`.
6. If the model needs an audit trail, invoke `adding-activity-logging` and add `ModelActivityMixin`.

### Add a Django system check

1. Choose an unused ID matching `posthog.<area>.<E|W><nnn>` (`<area>` must be the product name for product checks).
2. Add the function in `posthog/checks.py` (core) or `products/<product>/backend/checks.py` (product) decorated with `@register_check(MY_CHECK_ID)`.
3. Import the product's `checks` module inside its `AppConfig.ready()` using an import-light path.
4. Run `python manage.py check` and `hogli test posthog/test/repo_invariants/test_system_check_ids.py`.

## Verification commands

Run only the checks scoped to what you changed:

| Check                            | Command                                                                                   |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| Django system checks             | `python manage.py check`                                                                  |
| Uncreated migrations check       | `python manage.py makemigrations --check --dry-run`                                       |
| Migration risk & hot-table gate  | `python manage.py analyze_migration_risk --fail-on-blocked`                               |
| Deleted migration guard          | `hogli lint:migration-deletions`                                                          |
| IDOR & fail-closed manager guard | `python .github/scripts/check-idor-model-coverage.py`                                     |
| Startup import budget test       | `hogli test posthog/test/repo_invariants/test_startup_import_budget.py`                   |
| System check ID invariants       | `hogli test posthog/test/repo_invariants/test_system_check_ids.py`                        |
| Separate-DB migration isolation  | `hogli test posthog/test/repo_invariants/test_migration_dependencies_share_a_database.py` |
| Python lint and format           | `ruff check . --fix && ruff format .`                                                     |
| Targeted tests                   | `hogli test <path/to/test.py>`                                                            |

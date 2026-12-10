# Products and isolation

This document describes the product slice in Hoggium.
Read [products/README.md](../../products/README.md) and [products/architecture.md](../../products/architecture.md) for the source text.
Read [../architecture.md](../architecture.md) for binding rules.
Do not restate those rules here.

## One product, four names

One product is one vertical slice.
The same slice has four names.

| Name            | Meaning                                | Where it is defined                  |
| --------------- | -------------------------------------- | ------------------------------------ |
| Product         | Self-contained feature area.           | `products/<name>/`                   |
| Django app      | Backend implementation of the product. | `products/<name>/backend/apps.py`    |
| Turbo package   | Build and test unit.                   | `products/<name>/package.json`       |
| Hoglint package | Boundary unit for import rules.        | `tools/hoglint/presets/posthog.toml` |

One product equals one Turbo package.
One product equals one Hoglint package.
Most code under `posthog/` and `common/` is the `core` Hoglint package.
No `ee/` directory exists in this fork.
`EE_AVAILABLE = False` in [posthog/settings/**init**.py](../../posthog/settings/__init__.py).

## Anatomy

A product folder has this shape.

```txt
products/<name>/
  __init__.py             # allows products.<name>.backend.*
  manifest.tsx            # scenes, routes, urls, tree items
  package.json            # @hoggium/products-<name>, peerDependencies
  backend/                # Django app
    __init__.py
    apps.py               # AppConfig: name, label, verbose_name
    checks.py             # optional; imported from apps.py ready()
    admin.py              # optional
    models.py             # or models/ package
    logic.py              # or logic/ package
    routes.py             # register_routes + api/webhook urlpatterns
    migrations/
    facade/               # only import surface for other products
      __init__.py
      api.py              # facade functions
      contracts.py        # frozen dataclasses
      enums.py            # optional exported enums
      temporal.py         # optional: TEMPORAL registration value only
      temporal_client.py  # optional: start/signal/query helpers
      testing.py          # optional: fixture helpers for other tests
    presentation/         # DRF views and serializers
      __init__.py
      views.py
      serializers.py
      urls.py
    tasks/                # Celery tasks
    temporal/             # workflows and activities
    max_tools.py          # optional MaxTool implementations
    hogql_queries/        # optional QueryRunner implementations
    webhook_consumers.py  # optional inbound webhook consumers
    management/commands/
    tests/
  frontend/
    components/  scenes/  hooks/  logics/
    generated/            # OpenAPI-generated TypeScript; never hand-edit
    tests/  e2e/
  mcp/                    # tools.yaml, instructions/, UI apps
  skills/                 # published agent skills
  services/               # optional services this product deploys
  packages/               # optional libraries or CLIs this product owns
```

## Counts (measured in this tree)

| Fact                                      | Count |
| ----------------------------------------- | ----- |
| Product `backend/` directories            | 95    |
| Product apps installed in `PRODUCTS_APPS` | 94    |
| `manifest.tsx` files                      | 90    |
| Products with `facade/`                   | 82    |
| Products with `presentation/`             | 69    |
| Products with `backend/hogql_queries/`    | 8     |

`products/demo/backend` has no `apps.py`.
It is therefore not an installed app.
`PRODUCTS_APPS` is in [posthog/settings/web.py](../../posthog/settings/web.py).
`hogli product:bootstrap` appends new entries there.

## Import rules

Use real Python paths.
Import from the product location.

```python
from products.feature_flags.backend.models import FeatureFlag
```

Use string app labels for relations.

```python
feature_flag = models.ForeignKey(
    "feature_flags.FeatureFlag",
    on_delete=models.CASCADE,
)
```

Do not import models from `posthog.models` for a product model.
Do not create re-export shims.
Do not create `products.feature_flags.models` as an alias.
Real paths keep migrations stable.
Real paths avoid circular imports.

Register the app with a short label.

```python
# products/feature_flags/backend/apps.py
class FeatureFlagsConfig(AppConfig):
    name = "products.feature_flags.backend"
    label = "feature_flags"
    verbose_name = "Feature Flags"
```

Keep product folder names underscore-cased.
Dashes break Python imports.

## Facade and contracts

The facade is the only import surface for other products.
Other products import facade functions only.
Other products never import product internals.

Rules for the facade:

- Put frozen dataclasses in `facade/contracts.py`.
- Put facade functions in `facade/api.py`.
- Put exported enums in `facade/enums.py`.
- Accept and return contracts only.
- Import no Django code in the facade.
- Import no DRF code in the facade.
- Import no `presentation/` code in the facade.
- Hoglint rule `facade-no-drf` enforces the DRF ban.

Contracts are frozen dataclasses.
Contracts carry no model instance.
Contracts carry no queryset.
Contracts carry no bare `Any`.

The `presentation/` layer sits above the facade.
Presentation holds serializers and views.
Presentation reaches product internals only through the facade.
Hoglint rule `presentation-uses-facade` enforces this.
A product whose views hold business logic is not isolated.

`routes.py` is the only core entry for views.
Core reads `register_routes(routers)` from it.
Core never imports a viewset by name.
See [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md).

## Hoglint levels and the ledger

Hoglint preset: [tools/hoglint/presets/posthog.toml](../../tools/hoglint/presets/posthog.toml).
Ledger: `hoglint.ledger` at the repo root.
Exceptions: `hoglint.exceptions.toml` at the repo root.

The preset defines one level.

| Level      | Meaning                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| `isolated` | turbo-discover may skip the full Django suite for a change in this product only, when no file of its watched set changes. |

Hoglint judges every product.
No product claims the level.
A product that passes is isolated.

Level `isolated` requires these rules.

| Rule                       | What it proves                                                      |
| -------------------------- | ------------------------------------------------------------------- |
| `reached-watched`          | Every product file that outside code reaches is in the watched set. |
| `wiring-watched`           | Wiring entry modules are in the watched set.                        |
| `presentation-uses-facade` | Presentation reaches internals only through the facade.             |
| `has-facade`               | The product has a facade.                                           |

Watched zones: `facade`, `presentation`, `migrations`.
Watch also the package `__init__.py` files above those zones.

### The ledger only shrinks

`hoglint.ledger` records existing debt.
The ledger is generated.
Do not hand-edit it.

- A count can go down.
- A count must not go up.
- `hoglint compare` blocks new debt in CI.
- A use that goes away leaves the ledger in the same change.
- Run `hoglint ledger shrink` to remove stale lines.
- New debt needs a reviewed exception in `hoglint.exceptions.toml`.
- Only a person accepts a new hand-out of a model class.
- Run `hoglint check --write-ledger` to regenerate.

Ledger lines record these findings: `model-crossings`, `get-model`, `drives`, `facade-signature`, `export-shape`, `level:isolated`.
Rule `public-surface` only reports.
It keeps no ledger lines.

`level:isolated` lines record each product that passes.
`hogli product:lint --all` fails when a product stops passing.
CI passes the pull request base with `--base`.
Local runs compare with the merge base of `origin/master`.

### Commands

```bash
hoglint check --all
hoglint compare
hoglint watched --level isolated
hoglint explain <rule>
hoglint ledger shrink
hoglint check --write-ledger
hogli product:lint --all
```

## Selective testing

turbo-discover reads Hoglint verdicts.
turbo-discover skips the full Django suite for an isolated product when the change touches no watched file.
`hoglint watched --level isolated` prints the watched set per product.
It also prints the reasons a product does not pass.

A non-Python file outside `frontend/` and test directories also runs the suite, except Markdown.
Hoglint watches Python modules only.
`package.json` and `turbo.json` change what Turbo selects.

### What makes the skip sound

The skip claims that a change in the product can only break the product's own tests.
Hoglint proves the import half of that claim.
It cannot prove the HTTP half.
Django tests dispatch in-process through the view stack.
Cross-cutting tests reach endpoints by URL with zero imports.

The design closes that channel by construction.

1. Keep presentation thin.
2. Keep behavior tests in-product.
3. Put the model surface in the watched set.
4. Put wiring entries in the watched set.

The model surface is always watched:

- `backend/models/` or `backend/models.py`.
- `backend/migrations/`.

A model is reachable with no import.
`apps.get_model`, migrations, admin and fixtures all reach it.
An import graph cannot see that.
A model or migration change always re-runs the full suite.

`wiring-watched` also watches:

- Modules with a signal receiver on a core or other product sender.
- Modules named by dotted path in outside tests as patch targets.
- Modules core loads by name through `load_product_modules`.
- `backend/apps.py` and modules it imports.
- `backend/admin.py` and modules it imports.
- Modules that register into a core or other product `register_*` hook.
- Modules core settings name by dotted path, such as middleware.
- Modules core's request pipeline imports (`request-path` rule).

A module Hoglint cannot place makes the level fail.

A product with no Django-side logic still fails the level without a facade.
That is an accept-the-cost choice.
It is not "isolated without a facade".

## Wiring couplings

Core sometimes needs behavior from a product, not data.
Examples: query runners, Temporal workflows, Max tools, Celery tasks.
These cross the boundary as classes.
They cross only under all three rules.

### Rule 1: approved interface

The class implements a core-owned base from the approved list.

| Base                                                         | Location                                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `QueryRunner`                                                | [posthog/hogql_queries/query_runner.py](../../posthog/hogql_queries/query_runner.py) |
| `MaxTool`                                                    | core AI tool base (no `ee/` in this fork)                                            |
| Temporal `@workflow.defn` / `@activity.defn` / `Interceptor` | [posthog/temporal/common/worker.py](../../posthog/temporal/common/worker.py)         |
| Celery `@shared_task`                                        | Celery                                                                               |

Core relies only on the base interface.
Core never relies on product-specific members.
Extending the list is a core pull request.
DRF viewsets are not in this channel.
Viewsets register through `routes.py`.

### Rule 2: designated location

The implementation lives in the designated wiring location.

| Location                               | Use                       |
| -------------------------------------- | ------------------------- |
| `backend/hogql_queries/`               | `QueryRunner` subclasses  |
| `backend/max_tools.py`                 | `MaxTool` subclasses      |
| `backend/temporal/`                    | workflows and activities  |
| `backend/tasks/` or `backend/tasks.py` | Celery tasks              |
| `backend/webhook_consumers.py`         | inbound webhook consumers |

`WEBHOOK_CONSUMERS` is a sequence in `backend/webhook_consumers.py`.
Core discovers it through `load_product_modules("webhook_consumers")`.
The registry validates each consumer at build.
Rule `webhook-consumers-use-facade` applies.

### Rule 3: validated registration

The registration point accepts only implementations of its base.
`MaxTool` registers by subclassing.
The Temporal worker validates every product declaration.
Celery discovery and `get_query_runner` do not validate yet.
See [05-hogql-and-clickhouse.md](05-hogql-and-clickhouse.md).

### Temporal declaration

`backend/facade/temporal.py` holds one value: `TEMPORAL`.
Its type is `TemporalRegistration` in [posthog/temporal/common/registration.py](../../posthog/temporal/common/registration.py).
The module holds nothing else.
No list, no workflow class, no helper.
Reference: `products/review_hog/backend/facade/temporal.py`.
A missing `TEMPORAL` stops every worker at startup.

## Model crossings (default-deny)

Django models never cross, with or without an approved base.
A model cannot be narrowed.
It still carries managers, `save()`, `delete()`, FK descriptors and reverse relations.

A product model may appear outside its product only in instance-free shapes.
Hoglint rule `model-crossings` identifies those shapes.

Allowed shapes:

| Shape                                                                                       |
| ------------------------------------------------------------------------------------------- |
| Annotation on an argument, return or variable                                               |
| `X.DoesNotExist`                                                                            |
| Nested class attribute, such as `X.Status`                                                  |
| `X._meta`                                                                                   |
| Manager chain ending in `values()`, `values_list()`, `count()`, `exists()` or `aggregate()` |
| Manager chain embedded in `Exists(...)` or `Subquery(...)`                                  |
| Signal sender                                                                               |
| Class passed to `cast(...)` or `get_or_create_team_extension(...)`                          |

Every other use is disallowed.
The check does not ask intent.
If a use is not instance-free, change the caller.
Move the code into the owning product.
Leave a facade function behind.

### Watched-models allowance

Four products hold temporary entries for load-bearing models.
The facade of an allowance product may hand out model classes.
The model surface stays watched.
The ledger keeps the debt on record.

| Product             | Classes                                                                     |
| ------------------- | --------------------------------------------------------------------------- |
| `warehouse_sources` | warehouse table, schema and source models                                   |
| `data_modeling`     | saved queries, drafts, annotations, managed viewsets, jobs, DAG, Node, Edge |
| `product_analytics` | `Insight`, `InsightVariable`                                                |
| `workflows`         | `HogFlow`                                                                   |

Retire an entry by moving consumer viewsets into the product.
Consumers then keep only ids and contracts.
Read the full rationale in [products/architecture.md](../../products/architecture.md).

### `apps.get_model` ratchet

Rule `get-model` counts every outside reference to any product model.
Tests and migrations are out of scope.
Production code must not add a new reference.
Seed product rows through a facade write function.
Use a `facade/testing.py` helper for fixture-only needs.

## Separate product databases

Four routes exist in [products/db_routing.yaml](../../products/db_routing.yaml).

| App label                 | Database                  |
| ------------------------- | ------------------------- |
| `stamphog`                | `stamphog`                |
| `visual_review`           | `visual_review`           |
| `warehouse_sources_queue` | `warehouse_sources_queue` |
| `ui_customization`        | `ui_customization`        |

How it works:

- [posthog/product_db_config.py](../../posthog/product_db_config.py) loads the YAML.
- `ProductDBRouter` in [posthog/product_db_router.py](../../posthog/product_db_router.py) routes reads to `{db}_db_reader` and writes to `{db}_db_writer`.
- Migrations run on `{db}_db_writer` or `{db}_db_direct`.
- Settings build the aliases in [posthog/settings/data_stores.py](../../posthog/settings/data_stores.py).
- `bin/migrate` runs `migrate_product_databases`.
- Local `DEBUG=1` auto-connects to `posthog_<db>` on localhost.
- An absent env var silently skips the route.
- Check `posthog.checks.check_product_db_routes` fails when one app routes to several databases.

Separate-database rules:

- No cross-database foreign keys.
- Postgres cannot enforce them.
- Use a plain `BigIntegerField` for `team_id`.
- Inherit `ProductTeamModel` from [posthog/models/scoping/product_mixin.py](../../posthog/models/scoping/product_mixin.py).
- Foreign keys within the same product database are fine.
- Fetch cross-database data through the facade using ids.
- Apps on a separate database must not have cross-database migration dependencies.
- New products get their own database by default through `hogli product:bootstrap`.
- Opt out only when the product has no models or is early prototyping.

## System checks

Put product checks in `backend/checks.py`.
`apps.py` `ready()` must import that module.
Django never runs a check whose module nobody imported.

Rules enforced by `hogli product:lint`:

- `apps.py` `ready()` imports `backend/checks.py`.
- No other product module registers a check.
- Every check id starts with `posthog.<product>.`.
- Example: `posthog.canvas.E001`.

Register checks with `register_check` from [posthog/checks.py](../../posthog/checks.py).
That module documents the id scheme.
`product:bootstrap` does not create the file.

## Bootstrap and registration

### Scaffold a new product

```bash
bin/hogli product:bootstrap <name>
```

The scaffold is already isolated.
It has a real facade and real contracts.
It passes Hoglint `isolated` from its first commit.
Bootstrap ends with `hoglint check --write-ledger`.

Commit `hoglint.ledger` in its own commit, after the product.
Reviewers then see the ledger change apart from the code.
`hoglint compare` fails a pull request without the line.

### Manual registration checklist

1. Create `products/<name>/` with underscore casing.
2. Add `__init__.py` and `backend/__init__.py`.
3. Add `backend/apps.py` with `AppConfig` and a short `label`.
4. Append the `AppConfig` path to `PRODUCTS_APPS` in [posthog/settings/web.py](../../posthog/settings/web.py).
5. Add `manifest.tsx` with scenes, routes, urls and tree items.
6. Add `package.json` named `@hoggium/products-<name>`.
7. Add `@hoggium/products-<name>` to `frontend/package.json` dependencies.
8. Keep product `package.json` deps as `peerDependencies` where possible.
9. Add `backend/routes.py` with `register_routes(routers)`.
10. Add `backend/routes.py` `api_urlpatterns` or `webhook_urlpatterns` for plain Django paths.
11. Add a separate-database route in [products/db_routing.yaml](../../products/db_routing.yaml), unless the product has no models.
12. Update `frontend/src/products.tsx` imports once, if the product adds icons.
13. Run `hogli product:lint <name>`.
14. Run `hoglint check --write-ledger` and commit the ledger separately.

Note: new icons need a manual import in `frontend/src/products.tsx`.
Manifests combine into `frontend/src/products.tsx` on build.
Imports do not combine automatically.

### `hogli product:lint` checks

`product:lint` validates structure and test wiring.

- `backend:test` script must exist.
- No `|| true` or `|| exit 0` in the test script.
- No no-op test script when `backend/` has test files.
- Pytest paths in the script must exist and contain tests.
- No `backend:contract-check` in `package.json` or `turbo.json`.
- Hoglint derives watched files; nothing reads that script.

Run:

```bash
bin/hogli product:lint <name>
bin/hogli product:lint --all
bin/hogli product:bootstrap <name>
```

## Nest then promote

Nest code under the owning product first.
Promote to a top-level directory only on a second real consumer.

| Code                          | Home                                            |
| ----------------------------- | ----------------------------------------------- |
| One product owns it           | `products/<name>/...`                           |
| More than one product owns it | top-level `packages/<name>/`                    |
| No single product owns it     | top-level `services/`, `tools/`, `cli/`, `hog/` |

Keep package names independent of location.
Package names use `@posthog/<name>` or `@hoggium/...`.
Relocation is then a path move with no import churn.

Register nested package paths in `pnpm-workspace.yaml`.
Register Python packages in the root `pyproject.toml` uv workspace.

Read [docs/internal/monorepo-layout.md](../../docs/internal/monorepo-layout.md) for the full rule.

## Exceptions

### `products/desktop/`

The desktop app is a nested standalone pnpm workspace.
It has its own lockfile, Node version and Biome toolchain.
It is excluded from the root pnpm workspace.
It has its own `desktop-*` CI.
Drive it with `hogli desktop:*` or `cd products/desktop`.
Read `products/desktop/AGENTS.md` for its architecture.

### `products/mobile/`

The mobile app is a standalone app outside the Django-plus-React shape.
Do not force it into the product backend pattern.
Release rules live under `products/mobile/releases/`.

## Skills

| Skill                                | Use it when                                                                              |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `isolating-product-facade-contracts` | Migrating a product to facade plus contracts.                                            |
| `writing-skills`                     | Publishing a product skill.                                                              |
| `adding-api-scopes`                  | Adding a scope object. See [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md). |
| `implementing-mcp-tools`             | Exposing product endpoints as MCP tools.                                                 |

## Verify

```bash
bin/hogli product:lint <name>
bin/hogli product:lint --all
hoglint check --all
hoglint compare
hoglint watched --level isolated
python manage.py check
```

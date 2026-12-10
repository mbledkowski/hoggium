# Hoggium AI agent documentation

This documentation set is for AI coding agents working in the Hoggium repository.
It maps the codebase structure, runtime architecture, exact file paths, invariants, pitfalls, step-by-step recipes, and verification commands.

Use this set to orient yourself quickly before editing code.
Do not treat this set as a substitute for the source code, binding rule guides, or task-triggered skills.

## Authority order

When two sources disagree, follow the higher authority:

1. **Source code, configs, and invariant tests**: code always wins over documentation.
2. **Root [AGENTS.md](../../AGENTS.md) and nested `AGENTS.md` files**: a directory's own `AGENTS.md` wins inside that subtree (for example, `posthog/temporal/AGENTS.md`, `rust/AGENTS.md`, `frontend/src/AGENTS.md`, `products/*/AGENTS.md`).
3. **Binding topic guides under `.agents/`**: open every guide whose area your diff touches before you edit or review.
4. **Skills under `.agents/skills/`**: invoke the matching skill first when its trigger fires (mandatory triggers live in [AGENTS.md](../../AGENTS.md)).
5. **This documentation set (`.agents/docs/`)**: operational map and recipes derived from code.

### Binding topic guides

| Guide                                                        | Read before you write or review                                                                                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [../architecture.md](../architecture.md)                     | App or dev-stack code in any language: entrypoints, `team_id` scoping, personhog, transactions, API schemas, async work, egress, storage, Django settings, Django admin, LLM gateway |
| [../code-style.md](../code-style.md)                         | Python, frontend components, kea logics, UI library choice (LemonUI vs quill), comments, tests, Markdown                                                                             |
| [../security.md](../security.md)                             | Auth, secrets, encryption/signing, service-to-service calls, raw SQL, HogQL strings, external origins, CSP inline scripts, security fixes or reviews                                 |
| [../ci.md](../ci.md)                                         | GitHub Actions workflows, `.nvmrc`, publish jobs, event ingestion tests, new-events-schema targets, flaky CI                                                                         |
| [../feature-usage-tracking.md](../feature-usage-tracking.md) | User-facing actions, menu items, scenes, or feature removals                                                                                                                         |
| [../agent-automation.md](../agent-automation.md)             | Automating conventions, hooks, `.claude/settings.json`, `lint-staged`, pre-commit checks                                                                                             |

## Fork identity

Hoggium is a fork of [`posthog/posthog-foss`](https://github.com/posthog/posthog-foss), focused on reliable self-hosted deployment.
It removes proprietary code and Cloud-only surfaces that do not apply to self-hosted installs.

Key fork invariants:

- **No `ee/` directory**: the enterprise package does not exist in this repository.
  Do not create files under `ee/`.
  `.github/scripts/check-no-new-ee-files.py` blocks new `ee/` files.
- **`EE_AVAILABLE = False`**: hardcoded in [posthog/settings/**init**.py](../../posthog/settings/__init__.py).
  Every code branch guarded by `settings.EE_AVAILABLE` resolves to its open-source path.
- **Empty `ee_urlpatterns`**: [posthog/ee_urls.py](../../posthog/ee_urls.py) exports an empty list.
- **Historical `ee` app label**: owned by `products.access_control.backend.ee_label.apps.EeLabelConfig` in [posthog/settings/web.py](../../posthog/settings/web.py), so shared access-control models keep their migration history without an `ee/` tree.
- **Cloud and billing surfaces removed or disabled**: preflight reports proprietary features unavailable, and no built-in PostHog Cloud API keys exist in [posthog/apps.py](../../posthog/apps.py).
- **Two CI workflows only**: only [docker-image-publish.yml](../../.github/workflows/docker-image-publish.yml) and [sync-upstream.yml](../../.github/workflows/sync-upstream.yml) run in this fork (see [../ci.md](../ci.md)).
- **Upstream sync**: [sync-upstream.yml](../../.github/workflows/sync-upstream.yml) runs [bin/sync-upstream](../../bin/sync-upstream) via manual `workflow_dispatch`.
  It reads the latest `Upstream-Snapshot:` commit trailer on `main`, applies upstream `posthog-foss` changes, refuses upstream `.lfsconfig` changes, and pushes a review branch `sync/posthog-foss-<tip>`.

### Known upstream doc drift

Some upstream-inherited docs still contain outdated notes.
Follow the code instead of these stale lines:

- [docs/internal/monorepo-layout.md](../../docs/internal/monorepo-layout.md) lists an `ee/` directory: `ee/` does not exist in Hoggium.
- [AGENTS.md](../../AGENTS.md) calls `posthog/api/__init__.py` the URL routing skeleton: `posthog/api/__init__.py` is now a lazy `__getattr__` shim over [posthog/api/rest_router.py](../../posthog/api/rest_router.py).
- `posthog/temporal/README.md` mentions `ee/` paths, Temporal Cloud, and an older `worker.py` layout: the real worker lives in `posthog/temporal/common/worker.py` and `posthog/management/commands/start_temporal_worker.py`.
- `rust/README.md` lists a partial crate set and retired names (`cyclotron`, `hogvm`): use [rust/Cargo.toml](../../rust/Cargo.toml) and [.github/rust-images.yml](../../.github/rust-images.yml) as ground truth.

## Documentation index

| #   | Document                                                               | Scope                                                                                                                                                     |
| --- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | [01-system-overview.md](01-system-overview.md)                         | Monorepo map, deployables, data stores, request/ingestion/async flows, dev ports, and dev vs hobby topologies                                             |
| 02  | [02-backend-core.md](02-backend-core.md)                               | Django settings, lazy API shim, request lifecycle, models, Team extensions, `team_id` scoping, transactions, migrations, checks                           |
| 03  | [03-products-and-isolation.md](03-products-and-isolation.md)           | Vertical product slices, `hogli product:bootstrap`, facade/contracts/presentation architecture, Hoglint rules, separate product DBs                       |
| 04  | [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md)           | `RouterRegistry`, `TeamAndOrgViewSetMixin`, permissions, API scopes, OpenAPI schema, generated TS types, and MCP tools                                    |
| 05  | [05-hogql-and-clickhouse.md](05-hogql-and-clickhouse.md)               | HogQL parser/AST/transforms/printers, `QueryRunner` dispatch, `posthog/schema.py` codegen, ClickHouse execution, and migrations                           |
| 06  | [06-frontend.md](06-frontend.md)                                       | React SPA, esbuild/Vite builds, product manifests, frontend layers, Kea logics, LemonUI vs quill, generated API clients, toolbar                          |
| 07  | [07-services-and-ingestion.md](07-services-and-ingestion.md)           | Rust workspace, Node.js workers, capture v0/v1, ingestion pipelines, Kafka topics, PersonHog gRPC fleet, and `services/`                                  |
| 08  | [08-async-work.md](08-async-work.md)                                   | Choosing and building Temporal workflows, Celery tasks and queues, and Dagster jobs                                                                       |
| 09  | [09-data-warehouse.md](09-data-warehouse.md)                           | Data warehouse products, PipelineV3 extract/queue/load architecture, vendor sources, direct query engines, and HogQL exposure                             |
| 10  | [10-dev-environment-and-hogli.md](10-dev-environment-and-hogli.md)     | `mise` activation, `bin/dev-exec`, `hogli` CLI framework and commands, `devenv/` intents, `phrocs`, Docker Compose, and DB helpers                        |
| 11  | [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md) | `hogli test`, pytest/Jest/Playwright/Rust/Go, Turbo selective testing, linters, git hooks, CI workflows, dual CLIs (`cli/` + `hog/`), verification matrix |
| 12  | [12-security-and-config.md](12-security-and-config.md)                 | Secrets and key management, CSP, auth/PSAK/re-auth, outbound egress, inbound webhooks, semgrep rules, and configuration hygiene                           |
| 13  | [13-playbooks-and-glossary.md](13-playbooks-and-glossary.md)           | End-to-end recipes for common tasks, troubleshooting checklists, and repository glossary                                                                  |

## Reading order by task type

Find your task in the table below.
Open the listed doc, binding guide, and skill before writing code.

| Task                                                            | Start with doc                                                                                         | Binding guide                                                                                                      | Skill(s) to invoke                                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Orient in repo or place a new directory                         | [01-system-overview.md](01-system-overview.md)                                                         | [../architecture.md](../architecture.md), [monorepo-layout.md](../../docs/internal/monorepo-layout.md)             | `placing-product-frontend-code` (for UI)                                                                         |
| Add or change a Django model or migration                       | [02-backend-core.md](02-backend-core.md)                                                               | [../architecture.md](../architecture.md)                                                                           | `django-migrations`, `adding-activity-logging`                                                                   |
| Remove a model, column, table, or product                       | [02-backend-core.md](02-backend-core.md), [03-products-and-isolation.md](03-products-and-isolation.md) | [../architecture.md](../architecture.md)                                                                           | `django-migrations`                                                                                              |
| Speed up or fix `django.setup()` import budget                  | [02-backend-core.md](02-backend-core.md)                                                               | [../architecture.md](../architecture.md)                                                                           | `django-startup-time`                                                                                            |
| Create, restructure, or isolate a product                       | [03-products-and-isolation.md](03-products-and-isolation.md)                                           | [../architecture.md](../architecture.md), [products/README.md](../../products/README.md)                           | `isolating-product-facade-contracts`, `writing-dataclasses`                                                      |
| Add or edit a DRF viewset, serializer, or scope                 | [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md)                                           | [../architecture.md](../architecture.md)                                                                           | `improving-drf-endpoints`, `adding-api-scopes`, `adding-project-secret-api-key-auth`                             |
| Expose an endpoint as an MCP tool or UI app                     | [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md)                                           | [../architecture.md](../architecture.md)                                                                           | `implementing-mcp-tools`, `implementing-mcp-ui-apps`                                                             |
| Write or optimize HogQL, a QueryRunner, or ClickHouse migration | [05-hogql-and-clickhouse.md](05-hogql-and-clickhouse.md)                                               | [../architecture.md](../architecture.md)                                                                           | `writing-clickhouse-queries`, `clickhouse-migrations`, `optimizing-clickhouse-and-hogql-queries`                 |
| Build or edit React components, scenes, or Kea logics           | [06-frontend.md](06-frontend.md)                                                                       | [../code-style.md](../code-style.md), [frontend/src/AGENTS.md](../../frontend/src/AGENTS.md)                       | `writing-ui-components`, `writing-kea-logics`, `adopting-generated-api-types`, `using-kea-disposables`           |
| Edit user-facing UI text or copy                                | [06-frontend.md](06-frontend.md)                                                                       | [../code-style.md](../code-style.md)                                                                               | `writing-user-facing-copy`, `announcing-behavior-changes`                                                        |
| Edit the floating toolbar or Chrome extension                   | [06-frontend.md](06-frontend.md)                                                                       | [../code-style.md](../code-style.md)                                                                               | `building-the-toolbar`                                                                                           |
| Change capture, Node ingestion, or Rust services                | [07-services-and-ingestion.md](07-services-and-ingestion.md)                                           | [../architecture.md](../architecture.md), `rust/AGENTS.md`                                                         | `building-on-capture-v1`, `adding-ingestion-warnings`, `ingestion-pipeline-doctor-nodejs`                        |
| Read/write person data or add a PersonHog RPC                   | [07-services-and-ingestion.md](07-services-and-ingestion.md), [02-backend-core.md](02-backend-core.md) | [../architecture.md](../architecture.md)                                                                           | `adding-personhog-rpc`, `reviewing-personhog-protocol`, `extending-personhog-test-harness`                       |
| Add a Temporal workflow, Celery task, or Dagster job            | [08-async-work.md](08-async-work.md)                                                                   | [../architecture.md](../architecture.md), `posthog/temporal/AGENTS.md`                                             | `building-dagster-jobs`                                                                                          |
| Add or extend a data warehouse source or loader                 | [09-data-warehouse.md](09-data-warehouse.md)                                                           | [../architecture.md](../architecture.md)                                                                           | `implementing-warehouse-sources`, `warehouse-source-new-version`                                                 |
| Start dev stack, fix broken env, or add a `hogli` command       | [10-dev-environment-and-hogli.md](10-dev-environment-and-hogli.md)                                     | [../architecture.md](../architecture.md)                                                                           | `hogli`, `run-posthog`, `querying-local-postgres`                                                                |
| Write tests, verify a change, or debug CI                       | [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md)                                 | [../ci.md](../ci.md), [../code-style.md](../code-style.md)                                                         | `writing-tests`, `verifying-changes`, `running-ci-preflight`, `authoring-ci-workflows`                           |
| Change `cli/` (`posthog-cli`) or `hog/` (`hog` CLI)             | [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md)                                 | [../architecture.md](../architecture.md)                                                                           | `developing-the-cli`                                                                                             |
| Handle secrets, CSP, re-auth, egress, or inbound webhooks       | [12-security-and-config.md](12-security-and-config.md)                                                 | [../security.md](../security.md)                                                                                   | `gating-sensitive-actions`, `routing-outbound-api-calls`, `adding-inbound-webhooks`, `using-redis-token-buckets` |
| Add a staff admin tool or panel                                 | [02-backend-core.md](02-backend-core.md)                                                               | [../architecture.md](../architecture.md), [posthog/admin/console/AGENTS.md](../../posthog/admin/console/AGENTS.md) | `extending-the-admin-console`                                                                                    |
| Look up a recipe or repo term                                   | [13-playbooks-and-glossary.md](13-playbooks-and-glossary.md)                                           | [AGENTS.md](../../AGENTS.md)                                                                                       | `writing-pr-descriptions`, `writing-code-comments`                                                               |

## How to keep these docs true

Documentation rots when code moves without updating the map.
Follow these maintenance rules:

1. **Fix drift in the same diff**: when you move a file, rename a symbol, change a command, or discover a factual error in `.agents/docs/`, fix the affected doc in the same PR.
2. **Do not duplicate binding rules**: link to [AGENTS.md](../../AGENTS.md) or `.agents/*.md` instead of copying rule paragraphs into `.agents/docs/`.
3. **Keep `docs/` rules intact**: do not create new files under top-level `docs/` unless a human requests that exact document (see [AGENTS.md](../../AGENTS.md)).
4. **Verify before editing counts or paths**: check file paths, symbols, and counts against the working tree instead of guessing from memory.
5. **Keep links relative and valid**: test every changed link target from `.agents/docs/`.

## Conventions used in this documentation set

Every file in `.agents/docs/` follows five conventions:

- **ASD-STE100 Simplified Technical English**: short sentences, active voice, one instruction per sentence, American English.
- **Semantic line breaks**: each sentence or independent idea sits on its own line with no hard column wrap, so diffs stay minimal.
- **Dated snapshot counts**: numerical counts in these files (such as 95 product backends, 90 manifests, 49 settings modules, 85 Rust workspace members, migration `1465`) are snapshots verified on `2026-12-08`.
  Verify exact counts from the checkout when precision matters.
- **Relative link format**:
  - Sibling documents use bare filenames: `[02-backend-core.md](02-backend-core.md)`.
  - Binding guides use `../<name>.md`: `[../architecture.md](../architecture.md)`.
  - Repository files use `../../<path>`: `[posthog/checks.py](../../posthog/checks.py)`.
- **Evidence over prose**: tables, exact file paths, exact symbol names, and runnable commands replace narrative summaries.
  Unverified claims are marked explicitly or omitted.

## Quick start for an agent session

Follow this order at the start of any coding task:

1. Identify the area you will touch using [01-system-overview.md](01-system-overview.md) and the task table above.
2. Open the matching binding guide(s) under `.agents/` and any local `AGENTS.md` in the target directory.
3. Invoke every mandatory skill triggered by your diff.
4. Read the relevant `.agents/docs/NN-*.md` document and inspect the target source files before editing.
5. Verify your change with the smallest sufficient check from [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md) (for example, `hogli verify --changed` or `hogli test <path>`).
6. Check if your change made any fact in `.agents/docs/` stale; update it in the same diff.

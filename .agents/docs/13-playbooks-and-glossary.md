# Playbooks and glossary

This file gives task recipes, a glossary, invariant index, and stale-doc warnings.
Read [README.md](README.md) for the doc map. Read [../../AGENTS.md](../../AGENTS.md) before any repo change.

## Playbooks

Use the smallest recipe that fits. Run the matching skill before editing when a recipe names one.

### 1. Add a product

Read first:

- [03-products-and-isolation.md](03-products-and-isolation.md)
- [../../products/README.md](../../products/README.md)
- [../../products/architecture.md](../../products/architecture.md)
- `/isolating-product-facade-contracts` when moving existing code.

Steps:

1. Scaffold: `hogli product:bootstrap <name>`.
2. Add backend under `products/<name>/backend/` (facade/contract/presentation split as needed).
3. Register API routes in `products/<name>/backend/routes.py` with `register_routes(routers)`.
4. Add frontend under `products/<name>/frontend/` when UI is product-owned; follow `/placing-product-frontend-code`.
5. Add `products/<name>/manifest.tsx` for scenes/routes/UI metadata when needed.
6. Add generated types/schema updates if API changed (`hogli build:openapi`).

Verify:

```sh
hogli product:lint --all
hogli verify --changed
```

### 2. Add or change an endpoint

Read first:

- [02-backend-core.md](02-backend-core.md)
- [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md)
- `/improving-drf-endpoints`
- `/adding-api-scopes` if token/MCP access changes
- `/adopting-generated-api-types` for frontend consumers

Steps:

1. Change serializer/viewset in `posthog/api/` or `products/<name>/backend/api/`.
2. Declare request/response schema (`@validated_request` or `@extend_schema`); add `help_text`.
3. Scope queryset by `team_id`/org context; set ownership fields server-side and read-only.
4. Add `required_scopes` and scope classification when exposed outside session-only internal UI.
5. Register route (product `routes.py` or core API router only when appropriate).
6. Regenerate API schema/types: `hogli build:openapi`.

Verify:

```sh
hogli test <changed_test.py>
hogli verify --changed
```

### 3. Add a model or migration (including product model move)

Read first:

- [02-backend-core.md](02-backend-core.md)
- [08-async-work.md](08-async-work.md) for task models if relevant
- `/django-migrations`
- [../../.agents/architecture.md](../../.agents/architecture.md)

Steps:

1. Decide ownership and table scope. New tenant model needs `team_id`.
2. Add model with explicit scoping base (`TeamScopedRootMixin` or product equivalent) unless exempt by review.
3. Create migration with Django; keep schema changes safe for rollout.
4. For model moves between apps/products, use `SeparateDatabaseAndState` as the migration skill requires.
5. For dangerous deletes/renames, follow two-phase patterns and migration-deletion lint rules.
6. Update admin/facade/contracts only as needed; no custom admin views/templates.

Verify:

```sh
hogli migrations:check
hogli test <affected_tests>
hogli lint:migration-deletions
```

### 4. Add a HogQL query kind or query runner

Read first:

- [05-hogql-and-clickhouse.md](05-hogql-and-clickhouse.md)
- `/writing-clickhouse-queries`
- `/optimizing-clickhouse-and-hogql-queries` for slow existing queries

Steps:

1. Add/extend query schema in `posthog/schema.py` or schema source that generates it.
2. Implement runner in `posthog/hogql_queries/` or `products/<name>/backend/hogql_queries/`.
3. Pick `Workload` explicitly for ClickHouse call sites.
4. Keep HogQL parameterized (`ast.Constant` placeholders); do not f-string user data.
5. Add tests near runner; include new-events-schema target entry if behavior depends on events schema/flag-call semantics.

Verify:

```sh
hogli test <runner_test.py>
hogli build:schema
```

### 5. Add a frontend scene

Read first:

- [06-frontend.md](06-frontend.md)
- [../../frontend/src/AGENTS.md](../../frontend/src/AGENTS.md)
- `/placing-product-frontend-code`
- `/writing-ui-components`
- `/writing-kea-logics`
- `/adopting-generated-api-types`

Steps:

1. Place code in `products/<name>/frontend/` for product-owned UI, or `frontend/src/scenes/<name>/` only when that tree owns it.
2. Add scene/route in product manifest or scene registry as required.
3. Put business logic in kea logic; keep React component focused on render.
4. Use generated API clients/types; do not hand-roll API types.
5. Add Storybook story for UI states when practical.

Verify:

```sh
pnpm --filter=@hoggium/frontend typescript:check
hogli test <component_or_logic_test>
hogli verify --changed
```

### 6. Add a Temporal workflow

Read first:

- [08-async-work.md](08-async-work.md)
- [`../../posthog/temporal/AGENTS.md`](../../posthog/temporal/AGENTS.md)
- [../../.agents/architecture.md](../../.agents/architecture.md)

Steps:

1. Define workflow/activity inputs and outputs; keep payloads under ~2 MiB gRPC boundary.
2. Pass large data by object storage/Postgres reference, not through workflow payloads.
3. Keep activities idempotent where retries can replay them.
4. Register workflow in the owning product/app temporal registration.
5. Add tests for workflow behavior and failure paths.

Verify:

```sh
hogli test <temporal_test.py>
```

### 7. Add a Celery task or schedule

Read first:

- [08-async-work.md](08-async-work.md)
- [../../.agents/architecture.md](../../.agents/architecture.md)

Steps:

1. Put task in owning app/product task module.
2. Keep task body thin; call domain logic function.
3. For side effects around DB transactions, schedule with `transaction.on_commit()`.
4. For analytics capture in Celery, use `ph_scoped_capture` (not `posthoganalytics.capture()`).
5. Add beat schedule entry only when periodic execution is required.

Verify:

```sh
hogli test <task_test.py>
```

### 8. Add a data warehouse source

Read first:

- [09-data-warehouse.md](09-data-warehouse.md)
- `/implementing-warehouse-sources`
- `/adding-inbox-sources` only for Self-driving Inbox signal-source work

Steps:

1. Create source under `products/warehouse_sources/sources/<vendor>/`.
2. Use `source.template` and shared `common/` base classes (`SimpleSource`, `ResumableSource`, `WebhookSource`).
3. Implement credentials/config schema, endpoint listing, and sync behavior.
4. Add tests and source config registration.
5. For new API version support, use `/warehouse-source-new-version`.

Verify:

```sh
hogli test <warehouse_source_test.py>
```

### 9. Expose an MCP tool

Read first:

- [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md)
- `/implementing-mcp-tools`
- `/improving-drf-endpoints`

Steps:

1. Ensure endpoint has clear serializer schema and stable operation.
2. Add/update product `mcp/tools.yaml`.
3. Run MCP scaffold/codegen commands from the skill when needed.
4. Confirm scopes and OAuth exposure are correct.

Verify:

```sh
pnpm --filter=@hoggium/mcp run scaffold-yaml -- --help
hogli build:openapi
```

### 10. Add an inbound webhook consumer

Read first:

- `/adding-inbound-webhooks`
- [02-backend-core.md](02-backend-core.md)

Steps:

1. Add consumer in `products/<product>/backend/webhook_consumers.py`.
2. Register consumer in the `WEBHOOK_CONSUMERS` registry rules expected by ingress.
3. Declare event types in the provider app; undeclared types fail registry expectations.
4. Keep consumer module cheap to import (no heavy side effects at import time).
5. Add provider incarnation under `posthog/ingress/<provider>/` and wire with `build_webhook_view()` when adding endpoint/provider.
6. A consumer name is a dedup/cache key: keep it stable and unique.

Verify:

```sh
hogli test <webhook_consumer_test.py>
```

### 11. Add a personhog RPC

Read first:

- [02-backend-core.md](02-backend-core.md)
- `/adding-personhog-rpc`
- `/reviewing-personhog-protocol` for protocol-shape changes

Steps:

1. Check eligibility (identity/lifecycle concern belongs in personhog).
2. Define proto and generate Python/Node clients.
3. Implement Rust service/storage/query path and router wiring.
4. Keep ORM fallback/routing pattern consistent with existing personhog-routed helpers.
5. Add compatibility and behavior tests.

Verify:

```sh
hogli test <personhog_related_tests>
```

### 12. Add an API scope

Read first:

- [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md)
- `/adding-api-scopes`

Steps:

1. Add scope object in `posthog/scopes/` (catalog/registry) and related scope registries.
2. Classify scope (internal/OAuth-hidden/privileged) correctly.
3. Update viewset `required_scopes` and MCP exposure as needed.
4. Regenerate schema/types if scope metadata affects generated artifacts.
5. Update scope tests.

Verify:

```sh
hogli test posthog/test/test_scopes.py
```

### 13. Debug CI red

Read first:

- `/debugging-ci-failures`
- [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md)

Steps:

1. Inspect with read-only `gh` commands first (run, jobs, failed logs).
2. Classify failure: test, lint/type, workflow, migration, generated drift, infra/flaky.
3. Reproduce the smallest local case.
4. Fix root cause; avoid rerunning CI blindly or posting to GitHub unless asked.

Verify:

```sh
hogli test <smallest_repro>
hogli verify --changed
```

### 14. Fix a flaky test

Read first:

- `/fixing-flaky-tests`
- `/writing-tests`

Steps:

1. Reproduce locally before editing.
2. Find root cause (timing, shared state, order, external dependency, fake timers).
3. Fix cause; do not add sleeps/retries/timeouts as masking.
4. Run N-repeat validation sized to observed flake rate.
5. Delete or re-level tests that provide no real regression value.

Verify:

```sh
hogli test <test_file>
```

### 15. Run local stack and demo data

Read first:

- [10-dev-environment-and-hogli.md](10-dev-environment-and-hogli.md)
- [../../AGENTS.md](../../AGENTS.md)

Steps:

1. Install env: `mise trust && mise install`.
2. Start stack: `hogli start` (interactive) or `./bin/start`.
3. Detached mode: `hogli up -d && hogli wait`.
4. Open app at `http://localhost:8010` (dev stack default from README).
5. Load demo data: `hogli dev:demo-data`.
6. Stop detached stack: `hogli down`.

Verify:

```sh
hogli status
```

## Glossary

| Term                                        | Definition                                                                                                                                               | Canonical path                                                                                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Team / organization / project / environment | Hoggium tenant model: organization owns projects; project contains environments/teams used as data boundary (`team_id`).                                 | [`../../posthog/models/team/`](../../posthog/models/team/), [02-backend-core.md](02-backend-core.md)                                           |
| personhog                                   | Person/group identity service boundary. Person/group tables are accessed through personhog client/routed helpers, not direct ORM in new code.            | [`../../posthog/personhog_client/`](../../posthog/personhog_client/), [02-backend-core.md](02-backend-core.md)                                 |
| phrocs                                      | Process orchestration wrapper used by dev tooling for running service groups/processes.                                                                  | [`../../bin/start`](../../bin/start), [10-dev-environment-and-hogli.md](10-dev-environment-and-hogli.md)                                       |
| mprocs                                      | Terminal process runner used by `bin/start`/hogli start for local dev stack processes.                                                                   | [`../../bin/mprocs.yaml`](../../bin/mprocs.yaml), [10-dev-environment-and-hogli.md](10-dev-environment-and-hogli.md)                           |
| hogli vs hoglint vs hog                     | `hogli` is repo dev CLI. `hoglint` is staged/full lint checker. `hog` is TypeScript/Bun Hoggium CLI successor under `hog/` (distinct from repo `hogli`). | [`../../bin/hogli`](../../bin/hogli), [`../../.husky/pre-commit`](../../.husky/pre-commit), [`../../hog/`](../../hog/)                         |
| HogQL                                       | Hoggium query language/AST layer over ClickHouse used by insights and query runners.                                                                     | [`../../posthog/hogql/`](../../posthog/hogql/), [05-hogql-and-clickhouse.md](05-hogql-and-clickhouse.md)                                       |
| facade / contract / presentation            | Product isolation layers: facade is narrow entrypoint, contract is typed boundary, presentation adapts transport/UI.                                     | [`../../products/architecture.md`](../../products/architecture.md), [03-products-and-isolation.md](03-products-and-isolation.md)               |
| watched set                                 | CI/test-selection concept: file set whose changes trigger specific workflow/test paths.                                                                  | [../../.github/workflows/](../../.github/workflows/), [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md)                   |
| ledger                                      | Hoglint ledger tracks baseline/fresh lint findings for comparison over time.                                                                             | [../../.husky/pre-commit](../../.husky/pre-commit), [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md)                     |
| PSAK                                        | Project secret API key (`phs_` prefix family for secret API keys). Used for scoped programmatic access.                                                  | [`../../posthog/models/personal_api_key.py`](../../posthog/models/personal_api_key.py), [12-security-and-config.md](12-security-and-config.md) |
| scope object                                | API scope unit used by personal API keys/OAuth/MCP permission checks (for example `feature_flag:read`).                                                  | [`../../posthog/scopes/`](../../posthog/scopes/), [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md)                                 |
| capture v1 options                          | Per-event `event.options` controls in capture v1 intake; distinct from event properties.                                                                 | `/building-on-capture-v1`, [07-services-and-ingestion.md](07-services-and-ingestion.md)                                                        |
| onboarding intent / capability              | Product onboarding selection state (intent) and enabled capability markers used to tailor setup flows.                                                   | product onboarding code under [`../../products/`](../../products/), [06-frontend.md](06-frontend.md)                                           |

## Invariant index

| Rule                                                                                                | Enforced by                                                                                 | Doc section                                                                                                                                |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Public repo: pushes are public forever; no secrets/customer data/derived fixtures.                  | [review]                                                                                    | [../../AGENTS.md](../../AGENTS.md), [12-security-and-config.md](12-security-and-config.md#public-repository-rule)                          |
| No `--no-verify` on push/commit hooks.                                                              | [review], hooks                                                                             | [../../AGENTS.md](../../AGENTS.md), [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md#hooks)                           |
| Agents do not merge PRs without explicit approval for that PR.                                      | [review]                                                                                    | [../../AGENTS.md](../../AGENTS.md)                                                                                                         |
| Tenant data must be team/org scoped.                                                                | `[lint: idor-lookup-without-team, check-idor-model-coverage.py]`                            | [02-backend-core.md](02-backend-core.md), [../../.agents/architecture.md](../../.agents/architecture.md)                                   |
| Do not add keys to dynamic settings.                                                                | `[lint: no-new-instance-settings]`                                                          | [12-security-and-config.md](12-security-and-config.md#configuration-and-secrets)                                                           |
| GitHub/Slack outbound calls go through egress.                                                      | `[lint: github-api-calls-go-through-egress*, slack-api-calls-go-through-egress*]`           | [12-security-and-config.md](12-security-and-config.md#outbound-egress)                                                                     |
| CSP is enforced; new origins need same-PR directive changes.                                        | [review], middleware                                                                        | [12-security-and-config.md](12-security-and-config.md#content-security-policy-csp)                                                         |
| No custom Django admin views/templates.                                                             | `[lint: no-new-custom-admin-views, no-new-custom-admin-templates]`                          | [12-security-and-config.md](12-security-and-config.md#django-admin-and-hoggium-admin-console)                                              |
| New encryption/signing purpose gets its own key; do not extend `SECRET_KEY`/`ENCRYPTION_SALT_KEYS`. | [review]                                                                                    | [12-security-and-config.md](12-security-and-config.md#configuration-and-secrets)                                                           |
| Do not extend `INTERNAL_API_SECRET`.                                                                | [review]                                                                                    | [12-security-and-config.md](12-security-and-config.md#configuration-and-secrets)                                                           |
| PR never publishes package/release.                                                                 | `[lint: github-actions-publish-on-pull-request]`                                            | [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md#ci-reality-in-this-fork)                                             |
| Workflow edits must not break unrebased open PRs.                                                   | [review]                                                                                    | [../../.agents/ci.md](../../.agents/ci.md), [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md#ci-reality-in-this-fork) |
| API schema/types are generated from serializers/OpenAPI.                                            | `[lint: build:openapi CI gate, prefer-codegen-api, test_generated_files_are_registered.py]` | [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md)                                                                               |

## Stale-doc warnings

These areas drift often. Verify against code before trusting old prose:

- `ee/` references in upstream-oriented docs: this fork has no `ee/` directory and runs with `EE_AVAILABLE=False`.
- [`../../rust/README.md`](../../rust/README.md) may be a partial crate list; confirm with `rust/` tree.
- [`../../posthog/temporal/README.md`](../../posthog/temporal/README.md) may contain historical/upstream links; confirm against current local tree and `posthog/temporal/AGENTS.md`.
- [../../AGENTS.md](../../AGENTS.md) mentions `posthog/api/__init__.py` as API routing skeleton while code also carries a lazy shim; trust the actual file behavior.
- [`../../devenv/README.md`](../../devenv/README.md) is a stub pointer.
- [`../../tools/hogli/README.md`](../../tools/hogli/README.md) says `scripts_dir` default is `bin/`; confirm actual command resolution in [`../../hogli.yaml`](../../hogli.yaml)/manifest when debugging script paths.
- Any doc claiming Cloud-only services or billing features should be checked against fork reality (self-hosted focus, no proprietary Cloud code).

When you find a stale instruction, fix it in the same diff and follow the code.

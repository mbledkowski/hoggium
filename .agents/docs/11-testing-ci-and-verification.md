# Testing, CI, and verification

This file covers local test commands, lint and format commands, hooks, CI reality in this fork, and the cheapest check for each change type.
Authority files (read, do not duplicate): [../../.agents/ci.md](../../.agents/ci.md), [../../.agents/code-style.md](../../.agents/code-style.md), [../../.agents/security.md](../../.agents/security.md), [../../AGENTS.md](../../AGENTS.md).

## `hogli test`: one entry point

Command definition: [`../../hogli.yaml`](../../hogli.yaml) (`test` -> `hogli_commands.test_runner:test_command`).
Implementation: [`../../tools/hogli-commands/hogli_commands/test_runner.py`](../../tools/hogli-commands/hogli_commands/test_runner.py).

Use:

```sh
hogli test <file_or_directory_or_node_id>
hogli test --changed
hogli test <target> --watch
hogli test <target> --skip-playwright
```

Auto-detect priority (first match wins):

| Input                                                                                  | Runner                                       | Notes                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `playwright/**/*.spec.ts`                                                              | Playwright (`pnpm exec playwright test ...`) | E2E spec only.                                                                                                                                                                                                                                                                                                                                                                                |
| `*.py` under `posthog/`, `ee/`, `products/`, `common/`, `dags/`, `tools/`, `services/` | `pytest -s ...`                              | `DEBUG=1`, `TEST=1`, `DJANGO_SETTINGS_MODULE=posthog.settings` come from [`../../pytest.ini`](../../pytest.ini). Runner also sets `REDIS_URL=redis:///` and macOS fork-safety env. Standalone `uv` project tests use that project's `uv run` path.                                                                                                                                            |
| `*.test.ts` / `*.test.tsx`                                                             | Jest or Vitest                               | `products/<name>/...` routes to `@hoggium/frontend` Jest (root config owns product roots). `products/desktop/` and `packages/agent/` route to nearest package Vitest (or workspace turbo test at root). `services/mcp/` routes to MCP Vitest config (`vitest.hono.config.mts`, `vitest.live.config.mts`, or integration config by path). Other paths use nearest `package.json` package name. |
| `*.rs`                                                                                 | `cargo test -p <crate>` or package target    | Finds nearest `Cargo.toml`; supports inline `#[cfg(test)]` and `tests/` layout.                                                                                                                                                                                                                                                                                                               |
| `*.go` or `go.mod`                                                                     | `go test <package>/...`                      | Runs from nearest `go.mod` root.                                                                                                                                                                                                                                                                                                                                                              |
| Directory                                                                              | Inferred by contents                         | Mixed directories fail closed; pass explicit files.                                                                                                                                                                                                                                                                                                                                           |

Node ID syntax (split on `::`):

| Language                | Example                                                         |
| ----------------------- | --------------------------------------------------------------- |
| Python pytest           | `hogli test posthog/api/test/test_x.py::TestClass::test_method` |
| Rust                    | `hogli test path/to/file.rs::test_function_name`                |
| Jest/Vitest name filter | `hogli test path/to/file.test.ts::"test name pattern"`          |

Behavior notes:

- `--changed` uses branch changes vs `master` plus uncommitted changes; it refuses to run on `master` and drops deleted paths.
- `--watch` is supported where the runner supports watch mode.
- `--skip-playwright` skips Playwright targets when a mixed selection includes them.
- Directory runs may print a hint in cloud task sandboxes to prefer `--changed` or one file.
- A cloud sandbox with a missing migrated `test_posthog` database prints a bootstrap hint; do not start a second database container.

## Per-stack test configuration

| Stack           | Source of truth                                                                                                                | Facts to know                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Python / Django | [`../../pytest.ini`](../../pytest.ini)                                                                                         | `--reuse-db`; `--no-migrations` is only for local/CI debug runs, not the default config. Plugins disabled for speed: warnings, tach, langsmith, faker, unraisable/thread exception collectors, durations by default. `asyncio_mode = auto`, module-scoped loops. Markers: `ee`, `clickhouse_only`, `skip_on_multitenancy`, `requires_secrets`, `requires_vendor_credentials`, `quarantine`, `persons_db_direct`, `raw_warehouse_source_credentials`, `covers_authentication`. Ignored paths include `posthog/user_scripts`, `services/stripe-mock`, `common/ingestion/acceptance_tests`, `tools/hogli*`, `products/desktop`, and others listed in `addopts`. |
| Frontend Jest   | [`../../frontend/jest.config.ts`](../../frontend/jest.config.ts), [`../../frontend/package.json`](../../frontend/package.json) | Root Jest collects `frontend/src`, `products/`, quill packages, and common packages. ESM modules are allowlisted in `transformIgnorePatterns`. `data-attr` is not a Jest concern; use selectors the code exposes. Frontend test CI builds products first and shards tests (`frontend/package.json` scripts).                                                                                                                                                                                                                                                                                                                                                 |
| Node.js tests   | package-local Jest configs                                                                                                     | `nodejs` uses local Jest config; `*.test.ts` is default, `*.serial.test.ts` only when shared mutable infra cannot be isolated (see [../../.agents/code-style.md](../../.agents/code-style.md) Tests).                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Playwright E2E  | [`../../playwright/playwright.config.ts`](../../playwright/playwright.config.ts)                                               | `testDir` is repo root; `testMatch` is `playwright/e2e/**/*.spec.ts` and `products/*/frontend/e2e/**/*.spec.ts`. Browser: Chromium only. `baseURL` is `http://localhost:8080` local, `http://localhost:8000` in CI. `testIdAttribute` is `data-attr`. Retries: env `PLAYWRIGHT_RETRIES` wins; else CI default 3; else local 2. Quarantine reporter reads `.test_quarantine.json`.                                                                                                                                                                                                                                                                            |
| Rust            | nearest `Cargo.toml`                                                                                                           | `hogli test` runs `cargo test -p <package> [test_name] -- --nocapture`. For full crate/lint checks, use `cargo test --locked` / `cargo clippy` / `cargo fmt` in the crate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Go              | nearest `go.mod`                                                                                                               | `hogli test` runs `go test` from module root for the package target.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Test value bar

Read before changing tests: [../../.agents/skills/writing-tests/SKILL.md](../../.agents/skills/writing-tests/SKILL.md).
For intermittent failures: [../../.agents/skills/fixing-flaky-tests/SKILL.md](../../.agents/skills/fixing-flaky-tests/SKILL.md).

Required bar (`/writing-tests`):

- Add a test only when it catches a realistic regression no existing test catches.
- Assert observable behavior through the public interface.
- Put the test at the lowest level that catches the bug.
- Extend the nearest existing test; parameterize variations (`parameterized` in Python, `test.each` in Jest).
- Keep tests deterministic, isolated, and cheap. No sleeps. No unpinned time bombs.

Flaky test rule (`/fixing-flaky-tests`):

- Reproduce locally before changing code.
- Fix the root cause. Do not mask with sleeps, retries, or larger timeouts.
- Prove with an N-run validation loop sized to the observed failure rate.
- Valid outcomes include delete or re-level a test that has no real value at its current level.

## Lint and format map

| Area                             | Command                                                                                                                                                                                                     | Notes                                                                                                                                                                                                                                                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Python lint/fix                  | `./bin/ruff.sh check . --fix`                                                                                                                                                                               | [`../../bin/ruff.sh`](../../bin/ruff.sh) activates venv if needed and runs `python -m ruff`. Ruff config lives in [`../../pyproject.toml`](../../pyproject.toml): line length 120, selected rule families (`B`, `C4`, `C9`, `E`, `F`, `I`, `T2`, `TID`, `W`, `RUF`, `PLC0415`, and others), with per-file ignores. |
| Python format                    | `./bin/ruff.sh format .` or `hogli format:python`                                                                                                                                                           | Use formatter after lint fixes.                                                                                                                                                                                                                                                                                    |
| Python type check (touched/fast) | pre-commit hook runs `uv run --no-sync ty check --force-exclude` for staged `*.py,*.pyi`                                                                                                                    | Fast feedback only.                                                                                                                                                                                                                                                                                                |
| Python type authority            | `uv run mypy .` (repo-wide)                                                                                                                                                                                 | [../../.agents/code-style.md](../../.agents/code-style.md): mypy follows imports, so never run a file subset as proof.                                                                                                                                                                                             |
| Frontend fix                     | `pnpm --filter=@hoggium/frontend fix`                                                                                                                                                                       | Runs Oxlint safe fixes plus Oxfmt. Suggestion fixes are not applied by `fix`.                                                                                                                                                                                                                                      |
| Frontend lint/check              | `pnpm --filter=@hoggium/frontend lint` / `pnpm --filter=@hoggium/frontend format:check`                                                                                                                     | Verify only.                                                                                                                                                                                                                                                                                                       |
| Frontend type check              | `pnpm --filter=@hoggium/frontend typescript:check`                                                                                                                                                          | Also used by `hogli verify` when TS/TSX files change.                                                                                                                                                                                                                                                              |
| Per-language format              | `hogli format:python`, `format:js`, `format:nodejs`, `format:rust`, `format:yaml`, `format:css`, `format:html`, `format:markdown`                                                                           | See [`../../hogli.yaml`](../../hogli.yaml) `quality` section.                                                                                                                                                                                                                                                      |
| Hoglint                          | `hoglint check --all`, `hoglint check --index --all`, `hoglint compare`, `hoglint ledger ...`                                                                                                               | Pre-commit runs `hoglint check --index --all` and blocks only on staged-line findings. CI runs full checks.                                                                                                                                                                                                        |
| Security semgrep                 | `semgrep --config .semgrep/rules/security/ .`                                                                                                                                                               | Enforced security rules live under [`../../.semgrep/rules/security/`](../../.semgrep/rules/security/).                                                                                                                                                                                                             |
| Workflow lint                    | `hogli lint:workflows` and `actionlint`                                                                                                                                                                     | Mechanical workflow rules. Source of truth for workflow conventions is the linter plus [../../.agents/ci.md](../../.agents/ci.md).                                                                                                                                                                                 |
| Extra lints                      | `hogli lint:frontend-layers`, `lint:workflows`, `lint:feature-flags`, `lint:migration-deletions`, `lint:api-ratchet`, `lint:duplication`, `lint:complexity`, `lint:size`, `lint:skills`, `lint:test-owners` | Use the specific lint when the changed area matches.                                                                                                                                                                                                                                                               |

## Hooks

Hooks live in [`../../.husky/`](../../.husky/).

| Hook         | Behavior                                                                                                                                                                                                                                                                                                                                                                                    | Do not bypass                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `pre-commit` | Skips lint-staged during merges. Runs warning scripts (fixture provenance, access-control doc sync, product scaffold, Claude hooks/settings checks, quill AGENTS, comment density, touched typing). Runs `hoglint check --index --all` and blocks on staged-line findings when filter says block. Runs `lint-staged` (routing in [`../../package.json`](../../package.json) `lint-staged`). | Never use `--no-verify`.                                         |
| `pre-push`   | Blocks pushes to `main`. Runs `hogli ci:preflight --strict` (through `mise x` when repo has `mise.toml`). Failure blocks push; advisories do not. Missing hogli/dev env prints a skip message and exits 0.                                                                                                                                                                                  | Never use `--no-verify`.                                         |
| `commit-msg` | Runs `hogli verify:gate` unless `HOGLI_VERIFY_GATE=off`. Exit code 3 from gate blocks the commit. Merge commits are skipped.                                                                                                                                                                                                                                                                | Do not bypass; fix verification or use the documented gate mode. |

`lint-staged` routing summary (`package.json`): Claude settings/AGENTS checks, service icon size check, manifest regeneration for `products/**/manifest.tsx`, format for JSON/YAML/CSS/JS/TS/nodejs/Rust/Python/HTML/Markdown, frontend constants feature-flag sort+format, desktop/mobile/agent Biome checks, Python `ruff check --fix` + format + `ty check --force-exclude`.

## Turbo selective testing

[`../../turbo.json`](../../turbo.json) defines task inputs, env, and pass-through env.

`backend:test` discipline:

- `inputs` include `backend/**/*.py`, selected extra roots (`stats/`, `skills/`, `scripts/`), `pyproject.toml`, `uv.lock`, and `common/**/*.py`. Do not add a leading `**/*.py` input; it would mark every product affected.
- `env` contains values that change SQL/results and must invalidate cache (`DATABASE_URL`, `REDIS_URL`, `CLICKHOUSE_HOST`, `TEST`, `PERSON_ON_EVENTS_V2_ENABLED`, `CLICKHOUSE_HOGQL_USE_NEW_EVENTS_SCHEMA`, `BATCH_EXPORTS_NEW_EVENTS_TABLE_ROLLOUT_PERCENTAGE`).
- `passThroughEnv` contains job credentials and runtime knobs that must reach pytest but must not key cache (`PYTEST_ADDOPTS`, `RUNNER_NAME`, `RUNS_ON_INTERNAL_PR`, sandbox/modal/S3 secrets, `COVERAGE_CORE`, `POSTHOG_PYTEST_HARD_EXIT`, `TEMPORAL_VERSION_CHECK_DISABLED`).

Frontend/Jest task notes:

- `test` depends on `^build`; JUnit env vars are in `env` (not pass-through) so enabling JUnit invalidates cache.
- Product test-skip conditions are product-specific; see [03-products-and-isolation.md](03-products-and-isolation.md) for product isolation and test ownership context.

CI notes (brief): keep env/pass-through discipline exact; Sentry/snob-style external reporting or CI-specific wrappers must not hide real test failures or stale cache behavior.

## CI reality in this fork

Read [../../.agents/ci.md](../../.agents/ci.md) before workflow changes.

- Only two workflows run in this fork: [`../../.github/workflows/docker-image-publish.yml`](../../.github/workflows/docker-image-publish.yml) (push to `main`, builds/pushes app and node images to GHCR) and [`../../.github/workflows/sync-upstream.yml`](../../.github/workflows/sync-upstream.yml) (manual dispatch on `main`, stages upstream snapshot branch for review).
- All pull request CI is GitHub-hosted upstream.
- A workflow edit reaches every open PR before rebase. New workflow requirements must degrade gracefully or be gated.
- Mechanical rules are enforced by `hogli lint:workflows` and actionlint.
- `hogli test:workflows` checks `.github/workflows` job selection against pinned expectations.
- `hogli ci:plan` shows CI plan decisions.
- A pull request never publishes a package or release. Semgrep rule `[lint: github-actions-publish-on-pull-request]` enforces publish-on-PR shape; reusable workflows need the same gate.
- `.nvmrc` controls Node.js version for workflows that use `actions/setup-node`.

`new-events-schema-targets.txt`:

- File: [`../../.github/new-events-schema-targets.txt`](../../.github/new-events-schema-targets.txt).
- A test belongs there when code it runs can produce different results on legacy vs native-JSON events schema (event properties reads, `use_new_events_schema()` / `settings.CLICKHOUSE_HOGQL_USE_NEW_EVENTS_SCHEMA` branches, flag-call helper paths, or `*.new_events_schema.ambr` snapshot ownership).
- Backend CI reruns listed paths against the native-JSON events table. Unlisted paths run only on legacy table.
- Add `test-new-events-schema` label when a diff needs the whole backend suite on both tables (for example event ingestion or broad event-read changes). Label while draft or push again after labeling, because label events do not start Backend CI.

## Verification matrix

Use [../../.agents/skills/verifying-changes/SKILL.md](../../.agents/skills/verifying-changes/SKILL.md). `hogli verify --changed` runs cheap layers and reports manual next layers.

```sh
hogli verify --changed
hogli verify --plan
```

Implementation: [`../../tools/hogli-commands/hogli_commands/verify_layers.py`](../../tools/hogli-commands/hogli_commands/verify_layers.py).
Decision table (first matching kind wins):

| Changed file kind                                                                      | Sufficient layer        | Cheapest command / action                                                                                           |
| -------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Docs or skills (`*.md`, `*.mdx`)                                                       | Static                  | `hogli verify --changed` (markdown format/check path as selected) or targeted format check.                         |
| CI workflow (`.github/workflows/*`, `.github/actions/*.yml`, `.github/actions/*.yaml`) | Static                  | `hogli lint:workflows`; run `actionlint` when available; `hogli test:workflows` for plan changes.                   |
| Migration (`*/migrations/*.py`)                                                        | Unit test               | Run migration-adjacent tests; run `hogli migrations:check` / migration safety checks from preflight when triggered. |
| Playwright spec (`playwright/*`)                                                       | End to end              | `hogli test <spec>` against a running stack.                                                                        |
| Test file                                                                              | Unit test               | `hogli test <test_file>` or `hogli test --changed`.                                                                 |
| DRF serializer/viewset (API schema triggers from build triggers)                       | OpenAPI                 | Start services if needed, run `hogli build:openapi`, commit generated types.                                        |
| SQL/HogQL (`*.sql`, `posthog/hogql*`, product HogQL query paths)                       | Unit test               | Run nearest query/runner tests; use ClickHouse-specific checks only when needed.                                    |
| Kea logic (`*Logic.ts`, `*Logic.tsx`)                                                  | Unit test               | Run nearest Jest/Vitest logic tests.                                                                                |
| CSS/SCSS                                                                               | Storybook/manual render | Render affected Storybook stories (`STORYBOOK_STORIES=<dir> pnpm storybook`) and compare before/after.              |
| React component (`*.tsx`)                                                              | Storybook/manual render | Render affected UI state; verify narrow width and interaction states.                                               |
| Django template (`*/templates/*.html`)                                                 | Stack                   | `hogli up -d && hogli wait`, then exercise the page.                                                                |
| App wiring (settings, URLs, routes, middleware, docker compose)                        | Stack                   | `hogli up -d && hogli wait`, then smoke the affected path.                                                          |
| Pure logic / fallback                                                                  | Unit test               | Run nearest unit test for the changed module.                                                                       |

`verify` static checks come from preflight checks (`ruff-lint`, `ruff-format`, `type-check`, `frontend-format`, `markdown-format`, `desktop-biome`, `agent-biome`, `workflow-lint`, `migrations`) plus verify-only checks (`oxlint`, frontend `typescript:check`, `skills-lint`) when triggered.

## Dual CLI rule (`posthog-cli` and `hog`)

Read [../../.agents/skills/developing-the-cli/SKILL.md](../../.agents/skills/developing-the-cli/SKILL.md) before touching `cli/` or `hog/`.

- Every change lands in both CLIs in the same PR, unless the command is one-side-only (document why in PR).
- `cli/` is Rust (`posthog-cli`, published). `hog/` is TypeScript/Bun (`hog`, successor). `hog/worker/` is Rust worker code shipped with hog.
- Symbol code is copied, not shared. Keep source-file header mappings and parity tests in sync.
- Upload parity is critical: bytes/content hashes/requests must match posthog-cli; regenerate/review goldens when Rust upload behavior changes (`hog/test/parity/`).
- Sampo changesets are required per side touched (`cli/.sampo/changesets/` package `cargo/posthog-cli`, `hog/.sampo/changesets/` package `npm/hog`); weekly vs immediate naming follows skill rules.

Test commands:

```sh
# posthog-cli
cargo test --locked --manifest-path cli/Cargo.toml
cargo clippy --locked --manifest-path cli/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path cli/Cargo.toml -- --check

# hog
pnpm --filter hog unit
pnpm --filter hog typecheck

# hog-worker (from hog/worker/)
cargo fmt -- --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
```

## Pre-push checklist

1. Run the smallest sufficient check for the diff (`hogli verify --changed` is the default selector).
2. Run targeted tests for changed behavior (`hogli test <file>` or `hogli test --changed`).
3. Run required format/lint for touched stack (or rely on staged lint-staged + preflight where safe).
4. If API schema changed, run `hogli build:openapi` and include generated output.
5. If workflow changed, run `hogli lint:workflows` (and `actionlint` if installed) and consider `hogli test:workflows`.
6. Do not use `git push --no-verify`.
7. Confirm push target is not `main`; open a PR.
8. Use `hogli ci:preflight --strict` mentally as the gate: pre-push runs it and blocks on failures.

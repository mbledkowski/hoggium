# Dev environment and hogli

This document describes the local dev environment.
It covers setup, the toolchain, `hogli`, and the dev stack.
Read it before you run a command or start a service.

Binding rules live in [architecture](../architecture.md).
Code style lives in [code-style](../code-style.md).
CI rules live in [ci](../ci.md).

## Setup from zero

1. Install mise.
2. Install Docker.
   Use OrbStack on macOS.
   Do not use Docker Desktop.
3. Trust and install the toolchain.

```sh
mise trust && mise install
```

4. Start the stack.

```sh
hogli start
```

5. Or start detached and wait.

```sh
hogli up -d
hogli wait
```

6. Open `http://localhost:8010`.
7. Load demo data.

```sh
hogli dev:demo-data
```

8. Reset the stack.

```sh
hogli dev:reset
```

9. Wipe everything (node_modules, venvs, rust, then reset).

```sh
hogli nuke
```

## Toolchain pins

| Tool        | Pin                  | Source                               |
| ----------- | -------------------- | ------------------------------------ |
| `uv`        | `0.13.10`            | `mise.toml`                          |
| `node`      | `26.13.1`            | `mise.toml`                          |
| `bun`       | `1.4.2`              | `mise.toml`                          |
| `go`        | `1.26.4`             | `mise.toml`                          |
| `rust`      | `1.91.1`             | `mise.toml`                          |
| `protoc`    | `29.3`               | `mise.toml`                          |
| `mprocs`    | `0.7.2`              | `mise.toml`                          |
| Python      | `==3.14.10` (exact)  | `pyproject.toml` `requires-python`   |
| Ruff target | `py313` (deliberate) | `pyproject.toml` `[tool.ruff]`       |
| `pnpm`      | `11.28.5`            | root `package.json` `packageManager` |

Notes:

- Python is pinned exactly.
  Ruff stays at `py313` on purpose.
  Do not "fix" the mismatch.
- Node engines: `>=26 <27`.
- `.nvmrc` drives CI Node.
- `pnpm-workspace.yaml` globs: `.`, `frontend`, `hog`, `playwright`, `nodejs`, `products/*`, `services/*`, `tools/*`, `common/*`, `packages/*`.
- Exclusions: `!products/desktop` and `!products/mobile`.
  Both are standalone workspaces with their own lockfiles.
  The root must not absorb them.
- `uv` workspace members: `tools/hogli`, `packages/owners-yaml`, `packages/personhog-proto`.

## Activation

`mise.toml` `[hooks].enter` runs `bash bin/dev-activate.sh`.
It also sources `bin/dev-shell.sh` for bash and zsh.

`bin/dev-activate.sh` runs on every mise activation.
It does the following:

| Step         | Effect                                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Git settings | Sets `blame.ignoreRevsFile` and `core.hooksPath=.husky`.                                                                                |
| Dependencies | Runs `pnpm install` and the phrocs build in parallel.                                                                                   |
| Python       | Runs `uv sync`. Python runs before `hogli`.                                                                                             |
| Symlinks     | Links `bin/hogli` and phrocs into the venv `bin/`.                                                                                      |
| Watch        | Spawns `hogli watch`. Skip if `POSTHOG_WATCH=0`, in CI, or already alive.                                                               |
| Hosts        | Writes `/etc/hosts` entries: `db`, `redis7`, `kafka`, `clickhouse`, `clickhouse-coordinator`, `objectstorage`, `seaweedfs`, `temporal`. |
| Env seed     | Copies `.env.example` to `.env` if `.env` is missing.                                                                                   |
| Stamp        | Touches the activation stamp.                                                                                                           |

Escape hatch: `bin/dev-exec`.

```sh
bin/dev-exec <command>
```

Use `bin/dev-exec` when a command is not found or the venv may be missing.
It copies `.env` from `.env.example` if needed.
It runs `mise exec -- bash -c ...`.
It verifies `HOGGIUM_DEV_ACTIVE=1` and that `HOGGIUM_DEV_ROOT` matches.
It runs `bin/dev-activate.sh`.
Then it `exec`s the command from the caller's cwd.

Trap: `mise x -- <command>` does not run activation.
Do not use `mise x` when the venv may be missing.
Use `bin/dev-exec`.

## Env files

Precedence in `bin/start` (first wins):

```text
shell env > .env.local > .env.development > .env.services
```

Only unset variables get set.
`hogli.yaml` `config.env.files` lists `[.env.development, .env.services]`.
Earlier wins.

`hogli.yaml` `config.env.secrets`:

- File: `.env.local`.
- Marker: `op://`.
- Wrap: `[op, run, --env-file, '{file}', --]`.

Commands with `needs_secrets: true` get 1Password CLI wrapping.
Do not commit `.env.local`.

## hogli framework

| Piece             | Location                               |
| ----------------- | -------------------------------------- |
| Manifest          | `hogli.yaml` (1,238 lines)             |
| Generic framework | `tools/hogli/`                         |
| Hoggium commands  | `tools/hogli-commands/hogli_commands/` |
| Framework docs    | `tools/hogli/README.md`                |
| Command docs      | `tools/hogli-commands/README.md`       |
| Entry wrapper     | `bin/hogli`                            |

The framework is generic and YAML-driven.
Command types: `cmd`, `bin_script`, `steps`, `click`.
Hooks API: prechecks, telemetry props, post-command hints, dotenv, secrets.

Hoggium commands are Python Click commands.
They load lazily on first use, not at startup.
The Click command `name=` must match the `hogli.yaml` manifest key.
Hide a command with `hidden: true` in the manifest only.
Never hide it with `@click.command(hidden=True)`.

Boot modules must stay cheap to import.
`hogli.yaml` `config.boot_modules`:

- `hogli_commands.worktree_packages`
- `hogli_commands.prechecks`
- `hogli_commands.telemetry_props`
- `hogli_commands.hint_hook`

Keep heavy deps out of boot modules.
Defer heavy imports into handler bodies.
`prechecks.py` is the canonical example.

### bin/ auto-discovery

Every executable in `bin/` becomes a `hogli` command.
Directories and non-executables do not.
Exclude a script with `scripts_exclude` in `hogli.yaml`.
Exclusions include `mprocs.yaml`, `mprocs-test.yaml`, `sandbox-entrypoint.py`, `lint-*.mjs`, `phrocs`, `start-local-ngrok`, `djlint.sh`.
`bin/` holds about 120 scripts.

### bin/hogli wrapper

`bin/hogli` ensures the venv is active.
It is worktree-borrow aware.
It aborts with a clear error if the `hogli` package is unimportable.
That error means a stale venv (after the `common/hogli/` to `tools/hogli/` restructure).
Fix it:

```sh
bin/dev-exec uv sync
```

Then run:

```sh
exec "$PYTHON_CMD" -P -m hogli "$@"
```

`-P` keeps the cwd off `sys.path`.
A worktree's own `hogli` package cannot shadow the installed one.

## Command map

Categories come from `metadata.categories` in `hogli.yaml`.

### devenv

| Command                       | Purpose                       |
| ----------------------------- | ----------------------------- |
| `dev:setup`                   | Interactive intent wizard.    |
| `dev:generate`                | Regenerate mprocs config.     |
| `dev:explain`                 | Explain intents.              |
| `dev:intents`                 | List intents.                 |
| `dev:regenerate-mprocs`       | Regenerate `bin/mprocs.yaml`. |
| `dev:list-units`, `dev:apply` | Hidden.                       |

Implementation: `tools/hogli-commands/hogli_commands/devenv/cli.py`, `generator.py`, `wizard.py`, `registry.py`, `resolver.py`.

### core

| Command                  | Purpose                                |
| ------------------------ | -------------------------------------- |
| `quickstart`             | Quick start.                           |
| `categories`             | List categories.                       |
| `dev:up`                 | Hidden alias of `start`.               |
| `dev:demo-data`          | `python manage.py generate_demo_data`. |
| `dev:bootstrap-project`  | Bootstrap a project.                   |
| `dev:sync-flags`         | Sync feature flags.                    |
| `dev:sync-hog-templates` | Sync Hog templates.                    |
| `dev:sync-user-settings` | Sync user settings.                    |
| `dev:shell-plus`         | Django shell plus.                     |
| `dev:reset`              | Full reset (see below).                |
| `dev:api-key`            | Create an API key.                     |

`dev:reset` steps, in order:

```text
docker:services:remove
-> docker:services:up
-> setup:python
-> services:ready
-> db:restore-schema  (or migrations:run)
-> dev:demo-data --skip-flag-sync
-> dev:sync-flags
-> ensure:local:setup
```

### start

| Command                                       | Purpose                                               |
| --------------------------------------------- | ----------------------------------------------------- |
| `start`                                       | `bin/start`. Attached mode.                           |
| `up`                                          | Extends `start`. Detached with `-d`.                  |
| `wait`                                        | `phrocs wait`. Blocks until ready.                    |
| `stop`, `down`                                | `phrocs stop`. Stops processes only. Docker stays up. |
| `start:backend`                               | Backend only. Hidden.                                 |
| `start:celery`                                | Celery only. Hidden.                                  |
| `start:frontend`, `start:frontend-vite`       | Frontend only. Hidden.                                |
| `start:worker`                                | Worker only. Hidden.                                  |
| `start:rust-service`, `start:go:service`      | Rust or Go service. Hidden.                           |
| `start:agent-proxy`, `start:aeo:fake-gateway` | Agent proxy or fake gateway. Hidden.                  |

### health checks

| Command                                                    | Purpose                |
| ---------------------------------------------------------- | ---------------------- |
| `services:ready`                                           | `bin/wait-for-docker`. |
| `check:dagster-graphql`, `check:hosts`, `check:video-deps` | Hidden checks.         |

### docker

| Command                  | Purpose                                                                         |
| ------------------------ | ------------------------------------------------------------------------------- |
| `docker:services:up`     | Intent-aware service start (`devenv.cli:docker_services_up`).                   |
| `docker:services:down`   | `docker compose -f docker-compose.dev.yml --profile "*" down --remove-orphans`. |
| `docker:services:remove` | Same plus `-v`. Prompts first.                                                  |

Deprecated hidden commands: `docker:deprecated`, `docker:dev`, `docker:dev-web`, `docker:backend`, `docker:frontend`, `docker:migrate`, `docker:worker`.
All say: use `hogli start` instead.

### migrations

| Command                                                 | Purpose                                                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `migrations:run`                                        | `bin/migrate` (Django + ClickHouse, parallel). Sets `DEBUG=1 CLICKHOUSE_MIGRATIONS_WITH_PROD_GRANTS=1`. |
| `migrations:clickhouse`                                 | `bin/migrate --scope=clickhouse`.                                                                       |
| `migrations:check`                                      | Dry run.                                                                                                |
| `migrations:status`, `down`, `up`, `sync`, `cache-sync` | Click commands in `hogli_commands.migrations`.                                                          |

### db

| Command                                           | Purpose                                                                                              |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `db:pg`                                           | `psql postgres://posthog:posthog@localhost:5432/posthog`.                                            |
| `db:ch`                                           | ClickHouse shell.                                                                                    |
| `db:dg`                                           | Duckgres (`:15432/ducklake`).                                                                        |
| `db:dump`, `db:restore`                           | `.postgres-backups/`.                                                                                |
| `db:prime-test-db`                                | Prime `test_posthog` for `pytest --reuse-db`.                                                        |
| `db:restore-test-db`                              | Restore test DB.                                                                                     |
| `db:download-schema`                              | Download the CI schema artifact.                                                                     |
| `db:restore-schema`, `db:restore-schema-if-fresh` | Apply the pre-migrated schema plus pending migrations. Click commands in `hogli_commands.db_schema`. |

### tests and verify

| Command                    | Purpose                                                         |
| -------------------------- | --------------------------------------------------------------- |
| `test`                     | Auto-detect runner (`hogli_commands.test_runner:test_command`). |
| `test:python`              | `pytest`.                                                       |
| `test:js`                  | Jest.                                                           |
| `test:e2e`                 | `bin/e2e-test-runner`. Sets up test DBs first.                  |
| `test:workflows`           | Workflow expectations.                                          |
| `test:quarantine`          | Quarantine report.                                              |
| `verify`                   | Cheapest sufficient layer (`verify_layers:verify`).             |
| `verify:gate`              | Commit-msg hook.                                                |
| `evals`, `evals:sandboxed` | Evals.                                                          |

See [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md).

### quality

| Command                                                   | Purpose                                                              |
| --------------------------------------------------------- | -------------------------------------------------------------------- |
| `lint`                                                    | `./bin/ruff.sh check . && pnpm --filter=@hoggium/frontend run lint`. |
| `format`                                                  | `pnpm format`.                                                       |
| `format:yaml/css/js/nodejs/rust/python/html/markdown/mcp` | Per-language formatters.                                             |
| `lint:python:fix`                                         | `bin/ruff.sh check --fix`.                                           |
| `lint:skills`                                             | Skill lint.                                                          |
| `lint:feature-flags(:fix)`                                | Feature flag constants.                                              |
| `lint:duplication`                                        | `bin/lint_duplication.py` (jscpd).                                   |
| `lint:complexity`                                         | Complexity.                                                          |
| `lint:test-owners`                                        | Test owners.                                                         |
| `lint:size`                                               | Warns over 1,000 lines.                                              |
| `lint:api-ratchet`                                        | API surface ratchet.                                                 |
| `lint:frontend-layers`                                    | Frontend layers.                                                     |
| `lint:frontend-css-coupling`                              | CSS coupling.                                                        |
| `lint:workflows`                                          | Workflow rules plus actionlint.                                      |
| `lint:migration-deletions`                                | Migration deletions.                                                 |
| `lint:semgrep-ratchet`                                    | Semgrep baseline ratchet.                                            |

### build

| Command                                                                                       | Purpose                                                                                   |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `build`                                                                                       | Smart change detection (Click).                                                           |
| `build:frontend`                                                                              | Frontend build.                                                                           |
| `build:schema`, `build:schema-json/python/latest-versions`                                    | HogQL schema.                                                                             |
| `build:openapi-schema`                                                                        | `python manage.py spectacular`.                                                           |
| `build:schema-mcp`, `build:openapi-types`, `build:openapi-mcp(-types/-tools)`                 | OpenAPI consumers.                                                                        |
| `build:openapi-cli-agent-scopes`, `build:openapi-webmcp-exec-tool`, `build:openapi-exec-docs` | CLI, webmcp, exec docs.                                                                   |
| `build:desktop-api-client`                                                                    | Desktop client. Warns and skips locally if the desktop toolchain is missing. Fails in CI. |
| `build:openapi`                                                                               | Full chain (see below). Needs the dev stack running.                                      |
| `build:grammar`                                                                               | HogQL grammar.                                                                            |
| `build:products`                                                                              | Product manifests.                                                                        |
| `build:skills`, `init:skill`, `sync:skill`, `unsync:skill`                                    | Skills.                                                                                   |
| `build:projections`                                                                           | Non-OpenAPI Python projections (`--check`, `--only NAME`).                                |
| `build:bot-definitions`                                                                       | Bot definitions.                                                                          |

`build:openapi` chain:

```text
openapi-schema
-> widget-types
-> parallel: frontend_types, mcp_types, mcp_tools, exec_docs
-> cli-agent-scopes
-> webmcp-exec-tool
-> desktop-api-client
```

Regenerate after serializer or viewset changes.
See [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md).

### tools

| Command                                                          | Purpose                        |
| ---------------------------------------------------------------- | ------------------------------ |
| `doctor`, `doctor:disk/zombies/ports/git/migrate-volumes/report` | Diagnostics.                   |
| `product:bootstrap/lint`                                         | Product scaffolding and lint.  |
| `product:isolate:scan/move`, `product:lint:owners/maturity`      | Isolation and maturity.        |
| `ci:preflight`, `ci:plan`                                        | Pre-push gate and job planner. |
| `tool:*`                                                         | Individual tools.              |
| `posthog:node`                                                   | Node REPL.                     |
| `start:mcp:server`                                               | MCP server.                    |
| `phrocs:build`                                                   | Build phrocs.                  |

### auth, desktop, owners, utilities, environment

| Category    | Commands                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| auth        | `posthog:login/status/logout`, `metabase:login/cookie`, `gateway:token/status`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| desktop     | `desktop:dev/test/typecheck/lint/lint:fix`. Nested standalone workspace, Biome.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| owners      | `owners:resolve/who/census/codeowners/unowned/lint/fmt`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| utilities   | `nuke`, `worktrees:clean`, `watch`, `pr:upload-image/video`, `git:signing-key`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| environment | `dev:env` (`bin/dev-exec bash`), `setup:python` (`uv sync --active`), `sandbox`, `dev:sandbox(:selftest)`, `dev:exec`, `dev:activate`, `sync:upstream`, `hobby:smoke`, `ensure:local:setup`, `dockerignore:drop:check`, `report:jest:timings`, `profile_migrations`, `build:recording:rasterizer:image`, `rasterize:recording:file`, `verify:ai:ingestion:stack`, `docker:worker:ai:training:privacy`, `warm:flags:cache`, `flags:jumphost`, `wait:for:postgres:tables`, `migrate:clickhouse:with:prod:grants`, `verify:metrics:pipe`, `send:dev:metrics`, `setup:gateway:e2e`, `docker:agent:proxy`, `start:desktop`, `start:ai:gateway`. |

## Dev stack runtime

`hogli start` runs `bin/start` (321 lines).

| Step            | Behavior                                                                                                                                                                                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lock            | Acquires `bin/start.lock` via `flock`. A second instance aborts. Remove `bin/start.lock` to force. Respects the sandbox preview lock (`/tmp/posthog-preview`) unless `HOGLI_SKIP_PREVIEW_CHECK=1`.                                                                                                                                   |
| Env layering    | Sources env files. Computes `PERSONS_DATABASE_URL`, `PERSONS_READONLY_DATABASE_URL`, `BEHAVIORAL_COHORTS_DATABASE_URL`, `FLAGS_READ_STORE_DATABASE_URL`, `CYCLOTRON_NODE_DATABASE_URL`, `DAGSTER_HOME=$REPOSITORY_ROOT/.dagster_home`. Tracing is off by default (`OTEL_SDK_DISABLED=true`). `--tracing` enables Jaeger at `:16686`. |
| Pre-hooks       | Runs `hogli doctor:zombies`, spawns `hogli watch` in the background (`POSTHOG_WATCH=0` opts out), then `hogli doctor:git`, `hogli doctor:ports`, `hogli doctor:migrate-volumes`. All are best-effort (`\|\| true`).                                                                                                                  |
| Process manager | `phrocs` (Go, `tools/phrocs/`, built per-checkout at `tools/phrocs/dist/phrocs`). `mprocs` only with the explicit `--mprocs` flag.                                                                                                                                                                                                   |
| Detached        | `hogli start -d` or `hogli up -d` runs `phrocs --detach`. Then `hogli wait` blocks until ready. `hogli stop` or `hogli down` stops processes only. Docker services stay up.                                                                                                                                                          |
| Config          | `hogli dev:generate` writes `.posthog/.generated/mprocs.yaml` from intent config. It falls back to `bin/mprocs.yaml` if `hogli` is unavailable. `bin/start --custom <path>` uses a custom config.                                                                                                                                    |

### Intent model

`devenv/intent-map.yaml` (462 lines) defines capabilities and intents.

- Capabilities: `core_infra`, `event_ingestion`, `celery_workers`, `temporal_workflows`, `personhog`, `nodejs_*`, `ai_gateway`, `desktop_app`, and more.
- Each capability declares `requires` and `docker_profiles`.
- Intents: `product_analytics`, `error_tracking`, `session_replay`, `feature_flags`, `experiments`, `llm_analytics`, and more.
- Each intent maps to a capability set.

`devenv/README.md` is a stub.
It points to `intent-map.yaml` and `bin/mprocs.yaml`.

The `docker-compose` shell in `bin/mprocs.yaml` is generated.
Generator: `tools/hogli-commands/hogli_commands/devenv/generator.py::build_static_docker_compose_shell`.
Edit the generator.
Run `hogli dev:regenerate-mprocs`.
CI preflight fails on drift.

### Process registry

`bin/mprocs.yaml` (783 lines) holds `procs:` entries.
Each entry has `shell`, `autorestart`, `ready_pattern`, `groups: {layer, tech}`, and optional `capability`.

Key procs:

| Proc                           | Ready pattern    | Notes                                                                                                                                                                                                      |
| ------------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend`                      | `Listening at`   | `bin/wait-for-docker objectstorage && ./bin/start-backend`.                                                                                                                                                |
| `frontend`                     | `VITE.*ready in` | `./bin/start-frontend`.                                                                                                                                                                                    |
| `docker-compose`               | generated shell  | `docker compose -p posthog -f docker-compose.dev.yml -f docker-compose.profiles.yml --profile dev_tools --profile dynamodb --profile etcd --profile observability --profile replay --profile temporal up`. |
| `celery-worker`, `celery-beat` | —                | Celery.                                                                                                                                                                                                    |
| `nodejs`, `ingestion*`         | —                | Several `PLUGIN_SERVER_MODE` variants on ports 6739-6746.                                                                                                                                                  |
| `temporal-worker`              | —                | Temporal worker (`bin/mprocs.yaml:193-207`).                                                                                                                                                               |
| `dagster`                      | —                | Dagster (`bin/mprocs.yaml:245`).                                                                                                                                                                           |
| `webhook-s3-sink`              | —                | Webhook sink.                                                                                                                                                                                              |
| Rust services                  | —                | `cymbal`, capture, feature flags, personhog, and more.                                                                                                                                                     |

## Docker compose files

`docker-compose.dev.yml` (1,072 lines) extends `docker-compose.base.yml`.
Declare new optional services with `profiles:` directly in `docker-compose.dev.yml`.
`docker-compose.profiles.yml` is a legacy overlay.
Do not add new entries there.

| File                                      | Purpose                                                                                |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `docker-compose.base.yml`                 | Base services.                                                                         |
| `docker-compose.dev.yml`                  | Dev services. Extends base.                                                            |
| `docker-compose.profiles.yml`             | Legacy overlay. Do not add here.                                                       |
| `docker-compose.dev-full.yml`             | Full dev stack.                                                                        |
| `docker-compose.images.yml`               | Publish builds (`app` from `Dockerfile`, `node` from `Dockerfile.node`, `rasterizer`). |
| `docker-compose.hobby.yml`                | Self-hosted hobby deploy.                                                              |
| `docker-compose.hobby.mirror-app.yml`     | Hobby mirror (app).                                                                    |
| `docker-compose.hobby.mirror-node.yml`    | Hobby mirror (node).                                                                   |
| `docker-compose.playwright.yml`           | Playwright.                                                                            |
| `docker-compose.sandbox.yml`              | Sandbox.                                                                               |
| `docker-compose.multinode-clickhouse.yml` | Multi-node ClickHouse.                                                                 |

Key services in base:

| Service                                                          | Notes                                                                                                                                                              |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `proxy`                                                          | Caddy on `:8010`. Routes `/s`, `/e`, `/i/v0/*`, `/i/v1/*`, `/batch`, `/capture`, `/flags`, `/surveys`, `/mcp`, `/public/webhooks`, and more. Points to `web:8000`. |
| `db`                                                             | `postgres:15.12-alpine`.                                                                                                                                           |
| `redis7`, `valkey`                                               | Redis-compatible stores.                                                                                                                                           |
| `clickhouse`                                                     | `26.9.44.6`.                                                                                                                                                       |
| `zookeeper`, `kafka`, `kafka-init`, `kafka_ui`                   | Kafka stack.                                                                                                                                                       |
| `objectstorage`                                                  | SeaweedFS.                                                                                                                                                         |
| `temporal`                                                       | Temporal server. Port `7233`, UI `8081`.                                                                                                                           |
| `maildev`                                                        | Mail dev.                                                                                                                                                          |
| `flower`                                                         | Celery monitoring.                                                                                                                                                 |
| `web`, `capture`, `replay-capture`, `capture-ai`, `capture-logs` | App services.                                                                                                                                                      |
| `feature-flags`, `property-defs-rs`, `usage-ingestion`           | Rust services.                                                                                                                                                     |
| `personhog-replica/router/router-leader/leader/writer/identity`  | PersonHog.                                                                                                                                                         |
| `hypercache-server`                                              | Cache server (`/surveys`, `/array/*`).                                                                                                                             |
| `plugins`, `ingestion-*`, `recording-api`, `livestream`          | Node ingestion.                                                                                                                                                    |
| `migrate`                                                        | Migrations.                                                                                                                                                        |

## Hobby deploy

- README hobby section: project `README.md`.
- Compose file: `docker-compose.hobby.yml`.
- Deploy script: `bin/deploy-hobby` (see `bin/` auto-discovery).
- Upstream sync: `hogli sync:upstream`, workflow `.github/workflows/sync-upstream.yml`.

## Pitfalls

- `hogli down` stops processes only.
  Docker infra stays up.
  Use `docker:services:down` to stop docker.
  Use `docker:services:remove` (prompted, `-v`) to wipe volumes.
  Use `hogli dev:reset` or `hogli nuke` for a full reset.
- `mise x` does not run activation.
  Use `bin/dev-exec`.
- A stale venv breaks `bin/hogli`.
  Fix it with `bin/dev-exec uv sync`.
- Worktree venv isolation: standalone `hogli` never adopts the main clone's venv.
  Hooks borrow via `bin/helpers/worktree-borrow.sh`.
- Port conflicts: run `hogli doctor:ports`.
- Zombie processes: run `hogli doctor:zombies`.
- Git state: run `hogli doctor:git`.
- Volume migration state: run `hogli doctor:migrate-volumes`.
- Never `git push --no-verify`.
  Pre-push runs `hogli ci:preflight --strict`.
  See [11-testing-ci-and-verification.md](11-testing-ci-and-verification.md).
- Boot modules must stay import-cheap.
  Defer heavy imports into handler bodies.
- The Click command name must match the manifest key.
- `bin/mprocs.yaml`'s docker-compose shell is generated.
  Edit `generator.py`, then run `hogli dev:regenerate-mprocs`.
- Python `==3.14.10` is exact.
  Ruff `target-version` stays `py313` on purpose.
- `products/desktop` and `products/mobile` are standalone workspaces.
  Do not add them to the root workspace.

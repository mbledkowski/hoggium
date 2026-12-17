# Verification recipes and known failure classes

Run each job alone. Use `bin/dev-exec <cmd>` when a tool is not on `PATH`. hoglint is `.hoggium-dev/venv/bin/hoglint`.

## Baseline

```sh
git worktree add --detach /tmp/baseline-wt <previous HEAD>
```

Give it its own venv (`uv sync` inside it, or `UV_PROJECT_ENVIRONMENT`). Remove it when done:
`git worktree remove --force /tmp/baseline-wt && git worktree prune`.
Run a failing test file there with the same command and flags as in the merged tree.

## Recipes

| Area                                      | Command                                                                                                                            |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| services/mcp unit                         | `pnpm --dir services/mcp exec vitest run --project unit`                                                                           |
| services/mcp hono                         | `pnpm --dir services/mcp exec vitest run --config vitest.hono.config.mts --hookTimeout 120000 --testTimeout 120000 --maxWorkers 3` |
| services/mcp workers                      | `pnpm --dir services/mcp exec vitest run --config vitest.workers.config.mts`                                                       |
| services/mcp types                        | `pnpm --dir services/mcp typecheck`                                                                                                |
| hog                                       | `cd hog && bun test`                                                                                                               |
| Jest (frontend and products)              | `cd frontend && pnpm exec jest <path> --maxWorkers=1` (paths start with `./` for `frontend/` and `../` for the rest)               |
| Python, new tests                         | `pytest -c pytest.ini <about 40 files> -q -n 2 -p no:cacheprovider --tb=line`                                                      |
| `.github/scripts`, `tools/hogli-commands` | from the repo root, `--confcutdir=<dir> -o addopts= -p no:django`                                                                  |
| Django                                    | `manage.py check`, `manage.py makemigrations --check --dry-run`                                                                    |
| Rust                                      | from `rust/`: `cargo check`, `cargo clippy --all-targets`, `cargo fmt -- --check`, only for touched crates (`-p <crate>`)          |
| Go                                        | `go build ./... && go vet ./...` in each module                                                                                    |
| Formatters                                | `pnpm exec oxfmt --check <files>`, `oxlint --quiet <files>`, `ruff check` and `ruff format --check`                                |
| hoglint                                   | `hoglint check --all` (rc 0 required)                                                                                              |

Pick the tests to run from what the sync changed:
files it added first, then files it modified that are close to the fork's own edits (MCP, hobby, access control, generated clients).
The `nodejs/` Jest suites need Postgres, Kafka and Redis and write to the dev stack. Run them only when the stack is the intended target.

## Fork-structural failures (not sync regressions)

Check each against the baseline, then report the class once.

- **No `ee/`.** `EE_AVAILABLE` is `False`.
  - `UserAccessControl` returns early, so tests that expect 403 get 200 (`products/access_control/backend/facade/user_access_control.py`).
  - Experiments routes register only under `EE_AVAILABLE`, so those tests get `Endpoint not found`.
  - Tests import `ee` and fail at collection with `No module named 'ee'`.
  - Sharing and signup tests that depend on SSO and social login fail the same way (about 60 at the last sync).
  - `TestLegacySessionBackends` loads `ee.api.authentication`.
- **Removed MCP products.** `services/mcp` unit and hono tests fail for the `docs-search` tool, the experiments MCP app, and flag counts that include removed products. The fork lacks 4 flags that upstream counts.
- **Rebrand mismatch.** Upstream-added tests expect "PostHog" where the fork prints "Hoggium".
- **Removed editor.** `MessageTemplate.test.tsx` and `SandboxSenderChoiceProvider.test.tsx` mock `react-email-editor`, which no source imports anymore.
- **No Temporal server.** Tests in `posthog/temporal/tests/` fail with connection refused when no local server runs.
- **Environment.** Missing `docker buildx`, optional deps (`trio`, `torch`, `onnx`, `jupyter_client`), and a `go` toolchain newer than the one installed (`clickhouse-udfs/util/go.mod`).
- **Stale `.oxfmtrc.json`.** Its `@posthog/*` import group is rebrand debt. Leave it.

## Sync-induced failures seen so far

Fix these in a separate `chore` commit.

- Upstream tests that assert billing, experiments or subscriptions MCP tools the fork deleted. Remove the assertions or the test, update the flag count.
- A new upstream test that reads a deleted file.
- A stale generated client after a product moved (regenerate).
- Hobby compose overlays or build contexts that use a renamed upstream service or the old `./posthog/` path.
- A fixture the rebrand missed, exposed by a newly added test.
- `hoglint.ledger` lines gone stale (`ledger shrink`) or new `removed:public-surface` records for functions the import removed.

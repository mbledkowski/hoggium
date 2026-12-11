# Pitfalls from past syncs

## Git and hooks

- **Not a merge.** `git merge upstream/master` fails: upstream snapshots are squashed and the old baseline is not an ancestor of the tip. Use `bin/sync-upstream`.
- **`git add -u` misses new files.** One sync had about 1,500 untracked paths. Use `git add -A`, then check `git status --porcelain` shows no `??`.
- **Noise in the stage.** Keep `common/storybook/storybook-timings.json` out (timing churn). Delete build artifacts such as `packages/agent/agent-shadow/agent-shadow`.
- **`index.lock` race.** lint-staged runs about 19 chunks, and each manifest chunk runs `pnpm build:products && git add`. They collide. Warm the build cache first, and commit with `scripts/git-retry-shim.sh`.
- **A killed commit leaves debris.** Expect a 0-byte `index.lock` and a `lint-staged automatic backup` stash. Remove the lock only when no git process and no `lsof` holder remains. Drop the stash only after its tree equals the index tree.
- **`git` is a shell builtin in some harness shells.** `GIT_EXEC_PATH` and environment tricks are ignored there. Call `/usr/bin/git`.
- **The eval `commit` namespace.** It commits only lines the agent wrote. It will miss a script-staged import.
- **Hooks reformat.** One sync reformatted 533 files (mostly import reorders and rewraps). That is fine when it is formatting only. Verify, do not assume.
- **hoglint rc 2 is not a pass.** The shadow filter lets the commit through when hoglint "did not finish". Run `hoglint check --all` yourself afterwards.
- **`hoglint compare --base` is slow** (over 2 minutes under swap). It leaves a `/tmp/hoglint-*` worktree when interrupted. Its residuals (growth keys, policy changes) come from upstream's own ledger and policy. The fork has no hoglint CI, so do not chase them.
- **The ledger rule.** Ledger growth or new exceptions staged with other files block the commit. Land them alone and first: ledger, then exceptions, then code.
- **Push.** Never push in this task. The first push of a branch is irreversible, and the repo is public. Check the diff for private or customer material before any push the user asks for.

## Machine

- **Heavy jobs kill the dev stack.** `tsc`, pytest, clippy and jest at the same time OOM-kill the docker services (exit 137/143). Run one at a time and use `nice -n 10`. Restart the minimal stack with `docker compose -f docker-compose.dev.yml up -d db redis7 zookeeper kafka clickhouse`, then poll `pg_isready` and ClickHouse `/ping`.
- **`/tmp` is RAM.** A baseline worktree with a venv took 8 GB. Delete it as soon as the comparisons finish.
- **Do not stop the user's dev stack** or their IDE processes.
- **The frontend `tsc` wrapper refuses** below 12 GiB of free headroom (rc 75). The wrapper's own constrained mode is: `cd frontend && GOMEMLIMIT=6GiB ./node_modules/.bin/tsc --noEmit --checkers 1`.
- **Background jobs share the tool deadline.** A job started with `&` is killed when its call's `timeout` ends. Pass a timeout at least as long as the job.
- **Cleanup races launch.** Do not put `pkill` or `rm -rf` of an output directory in the same parallel tool block as the command that uses it.
- **Capture the right exit code.** `jest ... | tail` reports the exit code of `tail`. Redirect to a file and read `$?` of the real command.

## Tools

- **The `edit` tool can reformat a whole file** (tabs, double quotes, semicolons) and ignore `.oxfmtrc.json`. After every edit run `git diff --numstat -- <file>`, then root `pnpm exec oxfmt <file>`. For a one-line change, a `git apply` patch is cleaner. oxfmt ignores `**/fixtures/**`, so JSON fixtures keep the churn.
- **Run oxfmt from the repo root.** The frontend-filter invocation fails with "Expected at least one target file".
- **Eval kernels are not retained** across turns. Re-create any helper state.

## Test runs

- **Wrong cwd gives false failures.** Run `tools/hogli-commands` tests from the repo root with `--confcutdir=tools/hogli-commands -o addopts= -p no:django`. From inside the folder, 7 extra tests fail on relative paths.
- **Never cross the venvs.** Merged code run with the baseline venv (or the reverse) fails on dependency skew such as personhog proto mismatches.
- **vitest default 10 s hook timeouts** fail whole files under load. Use `--hookTimeout 120000 --testTimeout 120000 --maxWorkers 3` before you call a failure real.
- **A stray `tests` package** can shadow a tool's own tests when run outside that tool's uv env (`tools/change-prover`). Run those in their own env or report them.
- **A glob can match non-tests** (`tools/runtime_test_map.py`). Check collection errors before you count them.
- **Run the sync's new tests first.** `git diff --name-only --diff-filter=A <prev> HEAD -- '*test_*.py'` is where regressions concentrate. Most are upstream tests for surfaces the fork removed.

## Classifying failures

- **Compare with the baseline, per test name**, with the same flags. Same failure in both means pre-existing. Report it, do not fix it.
- **Decide which side is wrong.** A brand mismatch can be a stale test, a missed fork rebrand in a fixture, or correct fork behaviour. Read the production source for the string. Fix the test or the fixture, not production copy, when production already says "Hoggium".
- **User-typed fixture data is not copy.** A test that types `PostHog/posthog#42` must still round-trip as typed.
- **Do not resurrect deleted editors or modules** to satisfy a mock. The canvas-editor suites fail at the baseline for that reason.
- **Prefer a narrow adapter over a gate flip.** Example: the fork hard-codes `documentEditorOffered = true` because the old editor is gone. Reverting that flag would bring dead paths back. Adapt the one component instead.
- **Frontend adapting to a thinner fork API.** When the fork's serializer lacks an EE-only field (for example `hidden`), set a safe constant in the consumer. Do not widen the backend serializer.
- **Tests that pin removed surfaces** (billing MCP tools, experiments MCP app): delete or narrow them, and say so. Update count assertions that include removed flags.

## Generated files

- Never hand-edit. Regenerate (`openapi:types`, `build:openapi-mcp-types`).
- A header count such as `MCP 71 enabled ops` is the generator's truth. Ignore an older number in a log.
- The schema file `frontend/tmp/openapi.json` is gitignored and needs the dev stack to regenerate. Use the existing one unless a serializer's meaning changed.

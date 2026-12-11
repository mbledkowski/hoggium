---
name: syncing-upstream
description: Import a new upstream snapshot (PostHog/posthog-foss master) into the Hoggium fork's main. Covers every stage - staging with bin/sync-upstream, conflict resolution, keeping the rebrand and removed surfaces, generated files, hoglint ledger order, a hook-safe commit, baseline-compared verification, follow-up commits, and cleanup. Use when asked to download, merge or sync upstream changes, when a staged snapshot fails the pre-commit hooks, or when judging whether a post-sync test failure is a sync regression or a fork-structural failure. Not for editing the sync workflow itself (use authoring-ci-workflows).
---

# Syncing upstream into the fork

The fork imports upstream as a **squashed snapshot**, never as a `git merge`.
Upstream publishes squashed snapshots, so the merge base is meaningless.
`bin/sync-upstream` does a three-way import from the last imported snapshot to the new tip and stages the result.
It never commits and never pushes.

Read [references/pitfalls.md](references/pitfalls.md) before stage 3. Most lost time in past syncs came from those traps.
Read [references/verification.md](references/verification.md) at stages 6 and 7 for test recipes and the known failure classes.

## Rules that hold in every stage

- Fork deletions win. `ee/`, cloud, billing, legal, hedgehog and devbox surfaces stay deleted. Never bring `ee/` back to make an upstream test pass. `EE_AVAILABLE` is hard-coded `False`.
- Protected paths never change: `.github/workflows`, `.github/actions`, `.depot`, `.husky`, `.gitmodules`, Dependabot config, `tools/workflow-plan`. The fork keeps only `docker-image-publish.yml` and `sync-upstream.yml`.
- The rebrand is a code change, never a find-and-replace. Frozen strings are API: event names, properties, flag keys, `data-attr` values, and fixture data a user typed.
- Upstream-added files keep upstream "PostHog" naming. Renaming them is a separate step, so brand mismatches in new tests are expected.
- Never use `--no-verify`. Never push. The pre-push hook blocks `main`, and the repo is public.
- Fix only what the sync broke. Report everything that fails the same way at the baseline.
- Technical text (commits, comments, reports) follows ASD-STE100: short, active, one instruction per sentence.

## Stages

### 1. Preflight

- Be on a clean `main`: no merge, rebase or cherry-pick state, empty `git status --porcelain`.
- Git LFS filters must be installed (`git lfs install`). The script refuses otherwise.
- Find the last baseline: `git log --first-parent -1 --grep='^Upstream-Snapshot:'`. Use `--base <sha>` only for the first sync.
- Check memory and `/tmp` first. `/tmp` is tmpfs, so it counts as RAM. Plan heavy jobs to run one at a time.
- Read `AGENTS.md` and the guides it lists. Read tree-local `AGENTS.md` files before editing unfamiliar trees.

### 2. Stage the snapshot

```sh
GIT_LFS_SKIP_SMUDGE=1 bin/sync-upstream            # baseline from the trailer
GIT_LFS_SKIP_SMUDGE=1 bin/sync-upstream --base <sha>   # first sync only
```

- Exit 0 means a clean staged import, or "Already synced". Exit 1 means conflicts are staged.
- It prints the trailer to put in the commit: `Upstream-Snapshot: <full tip sha>`.
- Check the scope: `git diff --cached --shortstat`. Check protected paths: `git diff --cached --stat -- .github/workflows .github/actions .depot .husky .gitmodules .github/dependabot.yml tools/workflow-plan` must print nothing. Review any `.lfsconfig` change by hand.
- `sync-upstream.yml` (manual `workflow_dispatch`) does the same on GitHub and pushes a `sync/posthog-foss-<tip>` review branch. It does not touch `main`.

### 3. Resolve conflicts and adapt

- Delete/modify conflicts on fork-deleted files: keep them deleted, then fix the importers.
- Content conflicts: resolve with a true three-way merge. Re-apply the rebrand only on lines upstream added.
- Triage the files where upstream changed lines that the fork had rewritten. A silently dropped upstream change is as bad as a dropped fork change.
- Confirm: `git ls-files -u` is empty, and `git grep -l -E '^(<<<<<<< |>>>>>>> )'` finds nothing.
- Fork overlays must follow upstream renames: the hobby compose overlays (`docker-compose.hobby.mirror-node.yml`), compose build contexts (`./hoggium/...`, not `./posthog/...`), and the hobby tests' env setup. `bin/hobby-installer/core/checks.go` (`InstallDir = "hoggium"`) is the layout authority.
- Toolchain pins: align `mise.toml` with upstream's `go.mod` versions when they move.

### 4. Sync the environment and regenerate

- `pnpm install`, `uv sync`, then rebuild workspace packages (for example quill).
- Regenerate, never hand-edit: `pnpm --filter=@hoggium/frontend run openapi:types`, `hogli build:openapi-mcp-types`. Run `hogli build:openapi` only when a serializer changed meaning. The generator's output is the truth, including header counts.
- A stale generated client is a common cause of new test failures after a product moves. Regenerate before you debug.

### 5. Static checks

Run on changed files or touched packages only, one heavy job at a time:

- `ruff check` and `ruff format --check` on changed Python.
- `manage.py check` and `makemigrations --check --dry-run` (needs the minimal dev stack).
- Typecheck `nodejs`, `services/mcp`, `hog`, `packages/agent`. For `frontend`, use the direct `tsc` command in the pitfalls reference when the wrapper refuses.
- `cargo check`, `clippy --all-targets` and `fmt --check` on the touched crates. `go build` and `go vet` in each Go module.

### 6. Test against a baseline

Classify every failure against a baseline worktree of the previous HEAD, run with identical flags and its own venv.
Fix the failures the sync caused. Report the rest. See [references/verification.md](references/verification.md).

### 7. hoglint

- hoglint blocks ledger growth and new exceptions when other files are in the same commit. Land them alone.
- If the code commit shows thousands of new findings against the old ledger, regenerate the ledger (`hoglint check --write-ledger`, then `--record-growth` for debt that comes from the import), commit it alone, then commit the code.
- After the snapshot: `hoglint ledger shrink` and `hoglint check --write-ledger --base <previous HEAD>`, in a separate `chore: update hoglint ledger` commit.
- Finish with `hoglint check --all` and require rc 0. Never hand-edit the ledger, exceptions or `hoglint.toml`.

### 8. Commit

- Stage with `git add -A`, never `git add -u` (it skips the new files). Then audit: no untracked files left, no build artifacts, no storybook timing churn, nothing under the protected paths.
- Subject `Sync upstream PostHog FOSS at <first 11 sha chars>`. Last paragraph `Upstream-Snapshot: <full sha>`. Use plain `git`, not the eval `commit` namespace. That namespace only tracks lines an agent wrote, and the import was staged by a script.
- Run the real hooks. With 10,000+ staged files, concurrent lint-staged chunks race on `index.lock`: warm `pnpm build:products` first, then commit through `scripts/git-retry-shim.sh`:

```sh
dir=$(.agents/skills/syncing-upstream/scripts/git-retry-shim.sh /tmp/gitexec)
GIT_EXEC_PATH=$dir /usr/bin/git commit -F <message-file>
```

- The hooks reformat hundreds of upstream files. Check the delta is formatting only before you trust it.

### 9. Follow-up commits, cleanup, report

- Keep the snapshot commit a pure import. Put the ledger and any test or adaptation fix in separate conventional commits: `chore` for tests, `fix` or `feat` only for production code.
- Remove scratch: baseline worktree (`git worktree remove --force`, then `git worktree prune`; it can be 8 GB of RAM), `/tmp/hoglint-*` leftovers, `/tmp/gitexec`, private `refs/omp/*` refs you made, gitignored wrappers you added. Check `git status`, `git stash list`, and the absence of `index.lock`.
- Report: HEAD before and after, each commit, hook behaviour, the formatter delta, hand fixes, the checks you ran after the last edit with exact results, failures left alone with the evidence they predate the sync, and what you did not run.

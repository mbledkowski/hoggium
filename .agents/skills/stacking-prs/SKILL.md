---
name: stacking-prs
description: >
  Create and manage GitHub native Stacked PRs in this repo with the `gh stack` CLI.
  Use when asked to stack PRs, split a large change into a stack, add a layer to a stack,
  restack or rebase a stack, adopt existing branches or PRs into a stack, check out
  someone else's stack, or land a stack. Covers creating and submitting stacks
  (draft-first), cascade rebases with `gh stack sync`, and merging layers through
  GitHub after explicit approval.
---

# Stacked PRs with `gh stack`

Before you divide a change into layers, check [things already tried](../../../docs/internal/ci-things-already-tried.md). It records when a stack cost more review effort than one PR.

GitHub's native stacked PRs are enabled on this repo.
A stack is an ordered chain of PRs where each one targets the branch of the PR below it; the bottom PR targets `main`.
GitHub tracks the chain as a first-class object: the PR UI shows a stack map, branch protections (code owner approval, required checks) apply to **every** layer including mid-stack ones, and CI that runs on `main` PRs runs on every layer.

Setup (this skill is written against `gh-stack` v0.1.0):

```bash
gh extension install github/gh-stack   # or: gh extension upgrade stack
```

Upstream docs: [about stacked PRs](https://docs.github.com/en/pull-requests/get-started/about-stacked-prs), [CLI commands](https://docs.github.com/en/pull-requests/reference/stacked-prs-cli-commands).

## In a cloud task sandbox, use `gh_stack` instead

The rest of this skill assumes a developer machine.
Cloud task runs block `git commit` and `git push` so unsigned commits cannot leave the sandbox, which takes out every `gh stack` command that publishes a stack — `submit`, `sync`, `push`, and `link` with branch arguments all push, and `gh stack add -m` commits.

There, build the stack from the signed-commit tooling and link it with the `gh_stack` MCP tool, which drives GitHub's Stacks REST API and never pushes:

1. Commit each layer with `git_signed_commit`, passing a new `branch` — the checkout already sits on the layer below, so the branch starts there.
2. Open each layer's PR with `gh pr create --base <branch of the layer below>`.
3. Link them with `gh_stack`, operation `create`, passing `pull_requests` bottom to top.

To restack a layer: check that layer out, `git rebase <its parent branch>`, then republish it with `git_signed_rewrite` passing `onto` = the parent branch.
`gh stack rebase` still does the rebase itself, but nothing may publish the result — `gh stack push` and `gh stack sync` both push.
`git_signed_rewrite` replays whatever local HEAD points at and uses `branch` only to pick which remote ref moves, so the layer has to be the checked-out branch or you publish the wrong history to it.

## Create a stack

```bash
gh stack init my-feature-db        # bottom branch, based on main
# ...commit...
gh stack add my-feature-api        # next layer, based on the previous branch
# ...commit...
gh stack add -Am "add UI" my-feature-ui   # stage all + commit in one step
```

- Adopt existing local branches (bottom to top): `gh stack init branch1 branch2 branch3`.
- Link PRs that already exist on GitHub, without local tracking: `gh stack link <pr> <pr> <pr>`, bottom to top (branch names and PR URLs work too). Pass a stack number first to append to an existing stack: `gh stack link <stack> <pr>`.
- Slice by reviewable unit: migration / backend / frontend, or mechanical-rename / behavior-change. Each PR must make sense to review and merge alone.
- Keep stacks shallow (2–4 layers). Every layer multiplies CI cost and rebase churn, and deep-stack pushes can trip GitHub's dispatch cap (see AGENTS.md, "Stacked PRs").
  The pre-push hook and the `Stack depth` check block a layer above the fifth open one (merged layers don't count).
  For more work on top, run `gh stack init --base <top branch> <new branch>` from `main`, because gh-stack refuses to start a stack from a layer of another one. Rebase the new stack onto `main` once the lower stack lands.
- Place a CI-heavy layer by how CI diffs it:
  - Most jobs pick their work from the layer's own diff against its parent, so such a layer does not make the layers above it heavy. A push to any layer below it starts its jobs again (see the duplicate-run note under "Iterate and keep in sync"). Put it low, unless it is the layer that still changes most.
  - A few steps diff against the base branch, so they repeat on layers above the change. A path-filtered job runs on every layer and computes affected crates when `rust/` or `proto/` differs. Backend jobs build the HogQL parser from source when `common/hogql_parser/` or `rust/hogql/parser/` differs, and Playwright jobs when `common/hogql_parser/` differs. Those builds repeat only on upper layers whose own diff starts backend or Playwright jobs. If upper layers do, put the parser change in the top layer.
- Put every change that moves a visual review snapshot, Storybook or Playwright, in the top layer.
  Visual review commits each approved baseline to the layer's branch, which forces a restack of every layer above it.
  If several layers need it, finalize bottom-up and restack after each one.

## Publish

When a push or the `Stack depth` check reports too many open layers, merge lower layers or split the stack.
To split a published stack, drop the upper layers with `gh stack modify`, then run `gh stack submit` from a retained lower branch first.
This publishes the smaller lower stack and releases the dropped pull requests from the original GitHub stack.
Check out a dropped branch, adopt the dropped branches bottom to top with `gh stack init --base <top retained branch> <dropped branches>`, then run `gh stack submit`.
Once the lower stack merges, rebase the upper stack onto `main`.

```bash
gh stack submit --auto
```

Pushes all branches, creates each PR with the correct base, and links the stack on GitHub.
`--auto` creates new PRs **as drafts**, the right default here, since drafts run the narrowed CI matrix.
Mark layers ready individually with `gh pr ready <n>`, or pass `--open` to mark everything ready.
Running `gh stack submit` with no flags opens an interactive editor for titles and descriptions instead.
New PRs default to ready-for-review in that editor, so flip its "CREATE AS" toggle if you want drafts.

Each layer is a normal PR: it needs a conventional-commit title and a description filled from `.github/pull_request_template.md`.

## Iterate and keep in sync

```bash
gh stack sync            # fetch, cascade-rebase onto main and each parent, force-with-lease push, sync PR state
gh stack sync --prune    # also delete local branches for merged PRs
```

- To fix a mid-stack layer: check out that branch (`gh stack down` / `gh stack switch`), commit, then `gh stack sync` (or `gh stack rebase --upstack` to rebase only the layers above you).
- On rebase conflict, sync restores all branches untouched; run `gh stack rebase`, resolve, then `gh stack rebase --continue` (or `--abort`).
- `gh stack view --short` shows status (`--json` for scripting); a `⚠` means that layer needs a rebase, which blocks merging. `gh stack checkout <stack-number|PR|URL>` pulls down and tracks a stack you don't have locally, including a teammate's.
- `gh stack modify` interactively reorders, folds, drops, or renames layers. `gh stack unstack` removes the stack on GitHub (`--local` to only drop local tracking).
- Batch work before syncing. Each sync force-pushes every rebased layer, and each one runs the CI jobs its own diff starts, so sync when you need the rebase, not to track main.
- A push that moves a layer and its base in one go sends that layer two `synchronize` events, one per moved ref (the same behavior [git-spice#966](https://github.com/abhinav/git-spice/issues/966) reports). Every workflow then starts twice, and a workflow with a concurrency group cancels the older run, so a `cancelled` row next to a passing one is this duplicate, not a test failure. To avoid it, push the layers one at a time, bottom first, about a minute apart: each layer then gets the extra run on its old head, and its own push supersedes that run cleanly.
- A cancelled duplicate still blocks the merge, because GitHub keeps its checks next to the newer green ones. Rerun it with `gh run rerun <run id> --failed` instead of pushing again.
- Layer branches move without you: ReviewHog and other bots push fix commits straight onto PR branches. `gh stack sync` fetches first and pushes with `--force-with-lease`, so it refuses when a branch moved; treat that refusal as "someone committed here, go read it", not "retry". Before any manual `git push` or rebase of a layer, `git fetch origin` and fast-forward onto the remote head. Never plain force-push a layer branch.
- The `ci:preflight` pre-push hook runs on these pushes like any other; never bypass it.

## Merging

An agent must obtain explicit user approval for the identified stack in the current conversation before merging any of its layers.

**Whole stack at once (default).**
GitHub merges a stack natively: merging the top PR merges every unmerged layer below it in order.
After approval, run `gh stack merge` (or merge the top PR in the GitHub UI).
Every layer being merged must individually be ready, approved and green — a mid-stack draft or missing approval blocks the layers above it.

**Bottom-first, one layer at a time.**
Merge the bottom layer with the normal GitHub merge button or `gh pr merge`; GitHub then retargets the next layer's base and updates the stack. Repeat after approval.

After either path:

```bash
gh stack sync --prune   # replay the remaining layers onto the squashed commit(s), drop merged branches
```

Every layer is gated on its own approving review, code owner review, required checks, and signed commits.
Rule bypass and auto-merge are both unsupported for stacks, so `--auto` won't help you here.

Never `gh stack sync`, `rebase`, or `push` while a layer has an in-progress merge; the force-push cancels it.
`gh stack push` skips branches GitHub reports as queued.

## Scripting

- List stacks: `gh api repos/{owner}/{repo}/stacks`; one stack: `.../stacks/<stack-number>`. Stack numbers come from the same sequence as PR numbers, so they never collide.
- Local stack state: `gh stack view --json`.

## Limits

All branches must live in the same repository (no cross-fork stacks), and the chain must be strictly linear: no branching structures, and every layer needs a rebase before it can merge.
GitHub Desktop doesn't support stacks at all.
These are preview-era constraints, so check the [upstream docs](https://docs.github.com/en/pull-requests/reference/stacked-prs-cli-commands) before concluding something is impossible.

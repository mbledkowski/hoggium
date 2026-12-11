#!/bin/sh
# Functions that let a plain `git worktree add` checkout run lint-staged /
# hogli / ruff / ty without its own node_modules or venv -- by borrowing the
# main clone's, but only when the worktree's lockfiles match the main clone's
# exactly. A mismatch means the worktree's branch changed deps, so borrowing
# would silently run the wrong versions -- callers fall back to today's
# behavior (local install) in that case.
#
# POSIX sh; sourced by the husky hooks and by bin/hogli (bash). Sourcing this
# file has no side effects -- callers invoke the functions below. Never
# `exit`s or `set -e`s since it runs inside the caller's shell.

# Echo the main clone root for the repo root given as $1, or nothing when $1
# is not a linked worktree. Linked worktrees have a `.git` file (pointing at
# the main clone's .git dir), not a `.git` directory.
posthog_main_repo() {
    [ -f "$1/.git" ] || return 0
    _ph_common="$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || return 0
    _ph_main="$(dirname "$_ph_common")"
    if [ "$_ph_main" != "$1" ]; then
        echo "$_ph_main"
    fi
    return 0
}

# Echo the first venv that exists under the root given as $1, or nothing.
posthog_find_venv() {
    for _ph_venv in "$1/.hoggium-dev/venv" "$1/.venv" "$1/env"; do
        if [ -d "$_ph_venv" ]; then
            echo "$_ph_venv"
            return 0
        fi
    done
    return 0
}


# Succeed when the install receipt $2 vouches for lockfile $1. flox activation writes
# each receipt in .flox/cache: "pending" before an install starts and a copy of the
# lockfile after the install succeeds, so a failed or interrupted install never
# vouches. A missing receipt means the clone has not activated since receipts
# existed, so only the lockfile compare applies, as before.
posthog_install_matches() {
    [ -f "$2" ] || return 0
    cmp -s "$1" "$2"
}
# Borrow the main clone's toolchain into the current shell's environment.
# Must be called with cwd = repo root (the hooks guarantee that). Pass `node`
# to skip venv and uv.lock checks when the caller only needs Node.
#
# mise tools come from the main clone's mise.toml, and only when the worktree's
# copy matches it: mise reads the config in its working directory, so running it
# from the worktree would let a branch's mise.toml choose what runs here. Only
# already-installed tool dirs are added and no mise [env] is applied, so the venv
# borrowed below is not overwritten.
posthog_worktree_borrow() {
    _ph_scope="${1:-all}"
    _ph_main="$(posthog_main_repo "$(pwd)")"
    [ -n "$_ph_main" ] || return 0

    if command -v mise >/dev/null 2>&1 && cmp -s mise.toml "$_ph_main/mise.toml"; then
        _ph_mise_paths=$(cd "$_ph_main" && mise bin-paths 2>/dev/null) || _ph_mise_paths=""
        _ph_mise_prepend=""
        while IFS= read -r _ph_bin; do
            if [ -d "$_ph_bin" ]; then
                _ph_mise_prepend="$_ph_mise_prepend${_ph_mise_prepend:+:}$_ph_bin"
            fi
        done <<EOF
$_ph_mise_paths
EOF
        if [ -n "$_ph_mise_prepend" ]; then
            PATH="$_ph_mise_prepend:$PATH"
        fi
    fi

    if [ ! -d node_modules/.pnpm ] && [ -d "$_ph_main/node_modules/.pnpm" ]; then
        # pnpm keeps its own copy of the lockfile it installed in node_modules/.pnpm, so a
        # `pnpm install` run by hand outside flox activation also counts.
        if ! cmp -s pnpm-lock.yaml "$_ph_main/pnpm-lock.yaml"; then
            echo "worktree: pnpm-lock.yaml differs from $_ph_main, skipping node_modules borrow -- run 'pnpm install --frozen-lockfile --filter=.'" >&2
        elif ! posthog_install_matches pnpm-lock.yaml "$_ph_main/.flox/cache/installed-pnpm-lock.yaml" ||
            ! posthog_install_matches pnpm-lock.yaml "$_ph_main/node_modules/.pnpm/lock.yaml"; then
            echo "worktree: $_ph_main has not finished installing this pnpm-lock.yaml, skipping node_modules borrow -- run 'pnpm install --frozen-lockfile --filter=.'" >&2
        else
            POSTHOG_BORROW_NODE=1
            PATH="$_ph_main/node_modules/.bin:$PATH"
        fi
    fi

    if [ "$_ph_scope" != "node" ] && [ -z "$(posthog_find_venv "$(pwd)")" ]; then
        _ph_main_venv="$(posthog_find_venv "$_ph_main")"
        if [ -n "$_ph_main_venv" ]; then
            if ! cmp -s uv.lock "$_ph_main/uv.lock"; then
                echo "worktree: uv.lock differs from $_ph_main, skipping venv borrow -- run 'bin/dev-exec true'" >&2
            elif ! posthog_install_matches uv.lock "$_ph_main/.flox/cache/installed-uv.lock"; then
                echo "worktree: $_ph_main has not finished installing this uv.lock, skipping venv borrow -- run 'bin/dev-exec true'" >&2
            else
                VIRTUAL_ENV="$_ph_main_venv"
                export VIRTUAL_ENV
                # uv ignores VIRTUAL_ENV -- UV_PROJECT_ENVIRONMENT is what lets
                # `uv run --no-sync` find the borrowed venv, and UV_NO_SYNC
                # keeps any other `uv run` from resyncing it against this
                # worktree's paths (which would corrupt it for the main clone).
                UV_PROJECT_ENVIRONMENT="$_ph_main_venv"
                export UV_PROJECT_ENVIRONMENT
                UV_NO_SYNC=1
                export UV_NO_SYNC
                PATH="$_ph_main_venv/bin:$PATH"
            fi
        fi
    fi

    export PATH
    return 0
}

# Agent automation

When automating a convention, try these in order — only fall back to the next if the previous isn't suitable:

1. **Linters** (ruff, oxlint, semgrep) — code pattern enforcement, always paired with CI
2. **lint-staged / husky** — file-level validation or warnings at commit time
3. **Skills** (`.agents/skills/`) — scaffold with `hogli init:skill`
4. **AGENTS.md instructions** — when automated enforcement isn't suitable

A warn-only check belongs in the `pre-commit` hook body rather than in a lint-staged task, because lint-staged discards the output of every task that exits 0.

## Environment setup

Use `bin/dev-exec` for normal development commands.
For an isolated toolchain, run `.agents/with-mise --prepare true` from the repository root, then `.agents/with-mise <command> [args...]`.

Use the interoperability tool to generate harness configuration outside the repository.
If it wires up session-start hooks, run [.agents/hooks/setup-code-signing.sh](hooks/setup-code-signing.sh) before [.agents/hooks/setup-mise.sh](hooks/setup-mise.sh) and allow 60 seconds for the mise hook.
The Claude adapter passes `CLAUDE_ENV_FILE` to both hooks and `CLAUDE_PROJECT_DIR` to the mise hook, which skips remote sessions.
Keep tool permissions and sandbox settings in the harness, not in this repository.

# MCP development guide

## Commands

Run from the repository root:

- `pnpm --filter=@hoggium/mcp run typecheck` - typecheck TS/TSX (no emit).
- `pnpm --filter=@hoggium/mcp run format` - apply Oxfmt only. `lint` and `format:check` verify only.
- `pnpm --filter=@hoggium/mcp run lint:fix` - apply safe Oxlint fixes (no behavior-changing suggestions).
- `pnpm --filter=@hoggium/mcp run fix` - before committing JS/TS/JSON/YAML/CSS/SCSS: safe Oxlint fixes + Oxfmt; fails if either fails.

## Guidance, descriptions and responses

Read [the guidance guide](src/hono/guidance/AGENTS.md) before adding a guidance rule or before putting advice/result-scope facts in a tool description or response. It defines which of the three holds a fact.

## Product-specific agent text

- Text about one product lives in that product's files. `[review]` Workflow -> `products/<name>/skills/`. Tool-result note -> `agent_note` in product `tools.yaml`. Server-instructions section -> `products/<name>/mcp/instructions/<section>.md`, imported into `src/lib/instructions-formatter.ts` via `products/*` alias. Read [Product instruction sections](CONTRIBUTING.md#product-instruction-sections) before editing (snapshots, budgets, evals). Keep product text out of shared `src/tools/exec.ts` and `src/templates/sections/`.
- Exception: redirect for a removed tool goes in `DEPRECATED_TOOL_REDIRECTS` in `src/tools/exec.ts`.

## Shared core: ask team-context-and-mcp first

Core (hits every customer agent): `src/tools/exec.ts`, `src/tools/exec-learn.ts`, `src/hono/instructions.ts`, `src/lib/instructions-formatter.ts`, `src/hono/guidance/`, and `cli-*`, `exec-*`, `basic-functionality`, `compact-instructions`, `skills-first`, `tool-search` sections in `src/templates/sections/`.

- A change to a core file from outside `team-context-and-mcp` is agreed with the team before you write it. `[review]` Before editing a core file, tell the user which file and why, then ask them to agree in `#team-context-and-mcp` or explicitly continue without it. Do not ask when the user says they are on the team.
- Stamphog does not approve a core change from an author outside the team, so a human must approve it. Request [`PostHog/team-context-and-mcp`](https://github.com/orgs/PostHog/teams/team-context-and-mcp) as reviewers.
- PR description must include a short **MCP core** note: what changes for every agent, and who agreed or that author continued without agreement.

## Unsolicited elicitation

Unsolicited elicitation interrupts an agent mid-task and puts a question in front of the user. Used carelessly it becomes spam.

- Interview recruitment is the existing path for research invitations. Read [interview recruitment guide](INTERVIEW_RECRUITMENT.md) before adding/changing a study (capability checks, exclusions, warmup, suppression, analytics).
- Check in with the MCP team before adding a new kind of unsolicited prompt (surveys, upsells, promotional questions), or before widening reach/frequency or weakening suppression/opt-out. `[review]`

Elicitation the user's requested task needs (clarification/confirmation) is separate.

## MCP Analytics

- Before changing MCP Analytics instrumentation, read [tracking and observability architecture](ARCHITECTURE.md#tracking-and-observability).
- Prefer `@posthog/mcp-analytics` for all MCP telemetry it supports. SDK owns reusable MCP Analytics behavior; server code provides typed data and Hoggium-specific integration.
- Do not duplicate SDK behavior (custom event capture, property mapping, session/identity handling, parallel instrumentation).
- Event/property names starting with `$mcp_` are owned by MCP Analytics SDKs. Do not invent/add/rename/reinterpret/manually populate `$mcp_*` fields in server code unless SDK explicitly exposes them.
- Before introducing a new MCP Analytics event/property/concept, check whether SDK already supports it or whether it belongs in SDK.
- If SDK lacks a required signal/event, discuss with `@team-mcp-analytics` in Slack (`#team-mcp-analytics`) before implementing. Prefer extending SDK when useful to other MCP Analytics customers; custom event can fit product-specific/one-off needs but sync first.
- Assign [`PostHog/mcp-analytics`](https://github.com/orgs/PostHog/teams/mcp-analytics) as reviewer on every PR that changes MCP Analytics instrumentation.
- PR description must include a short **MCP Analytics** note: changed analytics behavior, why needed, and whether it uses existing SDK support or requires something new.

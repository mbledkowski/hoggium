# Signals Skills

Two skill families live here:

1. **Official Hoggium skills** (`signals/`, `inbox-exploration/`, `authoring-scouts/`, `exploring-scouts/`, `working-with-scouts/`, `managing-self-driving-spend/`) — published via `products/posthog_ai/dist/skills/` for MCP users. Teach querying/reasoning about signals data, scout authoring/exploration, and self-driving spend. `inbox-exploration/` also serves personal top-N inbox via `inbox-reports-list` `sort=personal` (alias `prioritizing-my-inbox`).
2. **Scout fleet** (`signals-scout-*/`) — canonical default skills read at run time by the headless Signals agent via `skill-get`. Mirrored onto each agent-enabled team's `LLMSkill` rows by `lazy_seed` (users can then edit/override per team). Not for direct human invocation.

## Scout fleet convention (`signals-scout-*`)

- A scout is a skill with a `SignalScoutConfig`. Harness globs `signals-scout-*` over team `LLMSkill` rows and auto-registers missing configs.
- Canonical content in this directory is mirrored to team `LLMSkill` rows by `scout_harness/lazy_seed.py` (see [scout_harness](../backend/scout_harness/AGENTS.md)). Manual fan-out: `sync_signals_scout_skills` (see [management](../backend/management/AGENTS.md)).

### Dispatch model

No sampling. Each `(team, skill_name)` has one `SignalScoutConfig` (`run_interval_minutes`, default 1440; `last_run_at`). Each coordinator tick: bound candidates to `signals-scout` flag allowlist (`guaranteed_team_ids` minus `skip_team_ids`), auto-register missing configs, dispatch due enabled scouts (most-overdue first, capped by `MAX_RUNS_PER_TICK`). Pausing = `enabled=False`; slowing = larger interval. See `scout_coordinator._collect_planned_runs`.

### Authoring a new scout

Add `signals-scout-foo/SKILL.md` and merge. Next coordinator tick (or `sync_signals_scout_skills --all-enabled`) discovers it, creates `LLMSkill` rows on agent-enabled teams, and auto-registers an enabled default-schedule config. No coordinator code change. Use `signals-scout-general` as template for broad scouts, a specialist for domain-tight ones.

### SKILL.md contract (non-obvious)

- Body is read at run time with `skill-get` (version-pinned, not inlined). References are progressively disclosed via `skill-file-get`. Keep body lean; push detail to references. Do not hard-wrap scout prose (semantic line breaks).
- Required frontmatter: `disable-model-invocation: true` (keeps description out of plugin skill listings; harness ignores it). Missing flag fails `hogli lint:skills`.
- Optional frontmatter (config-shaping, not in content hash): `scout-tags` (seeded at config creation only; never backfilled), `scout-display-name` (seeded and reconciled only when blank), `scout-structured-output-schema` (path to bundled JSON Schema; validated at discovery; reconciled only when null; config API refuses clearing shipped schema to null on canonical scout), `scout-role` (`operational` only for fleet-watching scouts; reconciled every tick but never overrides a person's pause; `withheld_skills` still applies), `scout-status`/`scout-deprecation` (`reason` required; `sunset_at` omitted means retire on next reconcile; only untouched seeded rows are retired/marked).
- A skill in this directory must name nothing that exists in only one project. Describe how to detect optional products; never assume they exist.

### Channels

- Most canonical scouts are **report-channel**: frontmatter `allowed_tools` includes `emit_report`/`edit_report`; they author `SignalReport`s directly (1:1, not weak `emit_signal` clustering). The report-channel contract lives in harness prompt (`scout_harness/prompt.py`), not in scout files. A report-channel scout keeps only domain-specific framing inline; no bundled `report.md` copy (exception: `signals-scout-anomaly-detection` keeps `references/report-contract.md` for its notebook/chart recipe).
- `signals-scout-general` is report-only. `signals-scout-workflows` is neither signal nor report channel (writes workflow suggestions); preserve its frontmatter/permissions.
- Legacy signal channel (`emit_signal`) exists only for custom scouts that did not opt into report tools; do not teach it for new scouts.

### Fleet roster (territory / discriminator)

- `signals-scout-first-report` — one-time onboarding investigation; hidden from non-staff pickers, never scheduled, emits at most one report per project.
- `signals-scout-general` — cross-product correlations no specialist covers; report-only.
- `signals-scout-ai-observability` — AI/LLM trace anomalies (cost/latency/error/token-share), not OTel spans.
- `signals-scout-apm` — OTel span RED anomalies per (service,operation) vs seasonality baseline; separate standing perf lane (N+1/expensive queries/caching) gated by scratchpad date. Raw logs are logs scout territory.
- `signals-scout-logs` — log rate/level/pattern shifts.
- `signals-scout-error-tracking` — issue spikes/regressions/suppression-rule churn.
- `signals-scout-feature-flags` — flag state-vs-traffic contradictions, ghost flags, distribution shifts without matching edits, debt pass (stale check owned by health checks; scout owns dead/stale-flag reports).
- `signals-scout-data-pipelines` — CDP destinations/transformations, batch exports, hog flows delivery health (not data warehouse imports).
- `signals-scout-data-warehouse` — external data source/schema sync integrity, webhook channels, materialized views (not product analytics on warehouse data).
- `signals-scout-revenue-analytics` — revenue/MRR/churn/segment shifts.
- `signals-scout-session-replay` — capture integrity + friction clusters; judgment over replay vision watch-gaps/cross-session aggregation. Exceptions per se belong to error-tracking.
- `signals-scout-replay-vision` — pull watcher over Replay Vision scanners (watch gaps, aggregate yes-rate/score/tag/theme shifts); complements per-session push.
- `signals-scout-surveys` — response-rate/sentiment/completion-funnel regressions; reads product skill `analyzing-survey-responses`.
- `signals-scout-web-analytics` — channel volume/attribution/entry-path/404 anomalies vs seasonality baseline; reads `investigating-web-traffic`.
- `signals-scout-web-vitals` — Core Web Vitals p75 vs Google thresholds and own history; deploy/flag correlation. Reads `web-vitals` skill refs.
- `signals-scout-experiments` — experiment validity (SRM, $multiple contamination, exposure stalls, mid-run flag mutations, lifecycle drift), not result reading. Files from `experiment-health-get` finding codes.
- `signals-scout-workflows` — workflow improvement suggestions via workflows suggestions API (not reports/signals); reads only workflows with "Suggest improvements" enabled.
- `signals-scout-observability-gaps` — structural gaps between captured events and insight/dashboard/alert coverage; P3 recommendations. Reads `auditing-tracking-coverage`.
- `signals-scout-insight-alerts` — triage of configured alert firings (missed/material/persistent), not re-detection.
- `signals-scout-csp-violations` — `$csp_violation` clusters/bursts/regressions/suspicious domains. Reads `investigating-csp-violations`.
- `signals-scout-anomaly-detection` — scored/legacy anomaly detection over viewed dashboards/insights; report-channel with notebook/chart recipe. Probes source liveness before quiet close-out on inactive projects.
- `signals-scout-business-metrics` — warehouse business-metric moves with key-driver analysis (approved data catalog metrics only).
- `signals-scout-health-checks` — judgment layer over Hoggium health issues (bundle/weight by blast radius/fixability/persistence), including ingestion_warning triage. Reads `triaging-health-issues`.
- `signals-scout-inbox-validation` — follow-up watcher (operational): validates resolved reports after soak; escalates dismissed reports only under strict gates. Emits only failed validations.
- `signals-scout-pr-follow-up` — merged PR follow-up: prove live, then check claimed effect/impact/side effects attributed to named PR. Confirms as memory.
- `signals-scout-missing-analytics` — merged PR measurability: missing event/property at success point only; no insight/dashboard/alert gaps (observability-gaps owns those).
- `signals-scout-unused-features` — reach-vs-use audit from telemetry (+ optional repo inventory); one report per area with fixed cause ladder.
- `signals-scout-product-analytics` — behavioral regression watcher for saved funnels/retention/lifecycle/stickiness/paths; rate regressions with steady denominators.
- `signals-scout-skills-store` — skill-hygiene watcher over `LLMSkill` store (report-channel). Ignores canonical seeded scout rows (`category: "scout"`).
- `signals-scout-customer-analytics` — per-account engagement/churn/expansion for commercially staked accounts.
- `signals-scout-customer-analytics-billing-and-usage` — per-account per-product usage/MRR shifts while account total holds.
- `signals-scout-billing` — org's own Hoggium bill (billing tools only), step + trajectory lanes; prices by tier schedule not percentages. Self-driving credits reported via read-only spend breakdown. Distinct from revenue-analytics and customer-analytics-billing-and-usage.
- `signals-scout-mcp-tool-calls` — MCP tool-quality watcher (`$mcp_tool_call`): failure/retry/latency/bloat/undiagnosable gaps, coverage-aware.
- `signals-scout-tasks` — Tasks delivery health (failure clusters) + weekly demand pass; systemic defect vs retry storm discriminator.
- `signals-scout-conversations` — support delivery health (SLA, first-response, backlog, concentration) on `$conversation_*` events.
- `signals-scout-dreaming` — operational memory upkeep for fleet scratchpad/report feedback (distill `learned:` + `dream:evidence:`), not a product surface.

## When editing

- Official skills (`signals/`, `inbox-exploration/`): disk is source of truth; published to `products/posthog_ai/dist/skills/`, not auto-synced to team rows.
- Scout skills: disk is source of truth; `lazy_seed` syncs to agent-enabled teams (diverged/hand-authored rows left alone). Manual fan-out: `python manage.py sync_signals_scout_skills --all-enabled`.
- If fleet shape changes (add/rename specialist, schema/frontmatter contract), update this file.

## Reference

- [scout_harness/AGENTS.md](../backend/scout_harness/AGENTS.md)
- `../backend/temporal/agentic/scout_coordinator.py`
- [management/AGENTS.md](../backend/management/AGENTS.md) (canonical skill sync)

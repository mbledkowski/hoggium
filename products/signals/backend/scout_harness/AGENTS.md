# Signals Agent Harness

Headless Signals scout: scheduled agent that explores a project, writes durable scratchpad, and emits findings into the Signals inbox (`signals_scout` / `cross_source_issue`) or authors reports directly on the report channel. Inverse of `report_generation/` (which researches one promoted report on demand).

Production: `SignalsScoutCoordinatorWorkflow` (30-min tick -> per-(team,skill) child workflows). Local: `run_signals_scout` (see [management](../management/AGENTS.md)).

## Mental model

`arun_signals_scout()` = one call -> one `SignalScoutRun` bridge row -> one sandbox session -> zero or more emitted signals/reports.

- `SignalScoutRun` is a thin bridge to a Tasks `TaskRun`; status/timing/error live on `task_run`. Single-flight is best-effort app guard (`_has_running_run` skips when prior run for same `(team, skill_name)` has `task_run.status = IN_PROGRESS`). No DB unique index on running status. `_self_heal_stale_runs` fails stranded `QUEUED`/`IN_PROGRESS` runs older than `STALE_RUN_CUTOFF_S` before guard.
- Failure-streak breaker: consecutive failures bump `consecutive_failure_count` (zeroed on success). At lane threshold (`failure_streak_pause_threshold`, per-schedule, DST-aware) runner pauses via `transition_status_by_system` (`paused_by_system`, `repeated_failures`, syncs `enabled=False`). Only scheduled runs feed streak. Breaker is half-open: coordinator dispatches one probe per `AUTO_PAUSE_PROBE_INTERVAL_S`; success resumes. Breaker may only resume its own `repeated_failures` pauses and never touches `paused_by_user`. Trip emits `signals_scout_config_auto_paused`. Config edit resets streak.
- Sandbox gets team MCP token + harness-internal tools. Skill body loaded into system prompt. Config (`SignalScoutConfig`, keyed by team+skill_name) controls `enabled`, `run_interval_minutes` or `run_cron_schedule`, model pin, network access, write scopes, emit/report actions.
- Scope posture (`scout_scope_posture` in `posthog/temporal/oauth.py`): fleet preset + `SignalScoutConfig.write_scopes` intersected with `SCOUT_GRANTABLE_WRITE_SCOPES` (and again at mint). Dry run (`emit=False`) withholds write scopes. Team-fallback acting user (`is_team_fallback`) narrows to `SCOUT_DEFAULT_WRITE_SCOPES`. Config default is `notebook:write`.
- `report_actions` grant: stamped on `metadata["report_actions"]` (empty on dry run/trial/team fallback). Only `make_it_green` and `resolve_conflicts` grantable; endpoint refuses scout's own `message`. Started run records scout run as parent (no personal MCP servers, no run start from its sandbox).
- Model resolved per run (`model_selection.resolve_scout_model`): config pin (only when `scouts-model-config` flag on) beats `scouts-model-selection` experiment; absence means agent-server default. Runtime adapter inferred from id. Service tier travels with selected model only; dropped on claude runtime.
- Network: `trusted` (default) uses shared `SIGNALS_REPORT_RESEARCH` env; `full` uses separate `SIGNALS_SCOUT_FULL_NETWORK` env (load-bearing split; `upsert_internal_sandbox_env` reasserts policy per call and reuses only `internal` rows).
- GitHub: always read-only (`github_read_access`) via ephemeral downscoped installation token; never persisted. `gh` prompt guidance renders only for report-channel scouts when flag allows and token mint feasible.

## Emit/report rules (critical)

- Default emit path goes through `emit_signal()` only (`signals_scout` / `cross_source_issue`). Harness pins `SCOUT_SIGNAL_WEIGHT = 1.0`.
- **Sanctioned carve-out**: report-channel scouts (`emit_report`/`edit_report` in `allowed_tools`) write full `SignalReport` via `scout_report/` service (`create_scout_report` / `update_scout_report`), which owns report row + bound `document_embeddings` signal write. Harness/tool code never touches `SignalReport` or embeddings directly.
- `emit_report` is retry-safe (idempotency key, partial unique index on `SignalReport.scout_idempotency_key`; replay skips LLM/Slack/autostart and records `idempotent_replay`). `edit_report` is not idempotent. Both track ids on run (`emitted_report_ids`, `edited_report_ids`) best-effort post-commit.
- Report quality checks (`tools/report_quality.py`) run before judge/store; repairs fix safe cases, hints are returned to scout. Suggested-prompt overflow is repaired by dropping prompt (never truncating). Brief is scout-only field (`MAX_REPORT_BRIEF_LENGTH`), safety-judged with title/summary; edit omits keeps, empty clears, value replaces.
- Metrics: max 6, whole-set replace semantics; omit/null preserves on edit, `[]` clears. Each needs bounded live `InsightVizNode`/`TrendsQuery` (`EventsNode`/`ActionsNode` only), one output series, no breakdown/compare. `affected_users`=`dau`, `affected_sessions`=`unique_session`. Snapshots optional fallback. Gated by `signals-report-metrics` for pipeline guidance/preservation; scout-authored metrics still safety-judged.
- Source issue filing: `source_issues` (max 5 GitHub issue URLs) stored as `source_issue` artefacts; edit additive. `emit_report` refuses if open report already names issue (returns `source_issue_already_reported`) unless link type allows separate report; create path rechecks under per-issue advisory lock.
- Repository/reviewer/decision edits are in-place (`edit_report`); repository normalization follows emit rules. No model-based repo selector inside emit request.

## Prompt and run context

- `prompt.py` builds system prompt: persona + skill body + relevant scratchpad + project profile + recent run summaries (filtered by skill). Channel fork: report-channel gets report persona/contract; others get signal persona. Shared: bootstrap, scratchpad, fleet seams, recency, close-out, linking section.
- **Caching invariant**: values that vary by team/run render in the block at the end of the prompt, never in prose above it (per-team before per-run). Moving interpolation up breaks prefix cache for whole fleet.
- Product-specific prompt injections must be gated by actual usage, fixed text, and nudge-not-rule (see data-catalog/business-knowledge/memory-upkeep patterns in source).
- Notes/routing: run note is untrusted steering (`_run_note_section`), check dispatch note is assignment. Reviewer guidance forks on `signals-research-reviewer-selection`; no backend fallback reviewer for empty list.
- Run metadata (`metadata` JSON) is server-written: top-level creation stamp (prompt version/channel/origin/flags/model pins when present) + `derived` booleans computed at finalize by `derived_metadata.py`. Nothing scout-authored. Missing `derived` means unknown. `structured_output_schema` stripped from serialized run output.

## Components (read source when changing)

- **Coordinator/scheduler** — `../temporal/agentic/scout_coordinator.py`, `scout_scheduler.py`: due-check dispatch, pacing/batching, slot-aligned anchors (cron/probe keep wall clock), per-team/global caps, breaker probes, background lanes/bands/backoff/budget, events.
- **Tools** — `tools/`: `emit.py` (signals), `scratchpad.py` (remember/forget/search; durable by default, optional expiry; overwrite keeps revision; run_id best-effort; pipeline stages use `pipeline:*` identity; scratchpad write scope separate from scout internal write), `notes.py`, `structured_output.py`, `messages.py`/`message_send.py`, `checks.py` (report check record/author/list/cancel; `record_check_result` not report-channel gated), `profile.py`, `runs.py`. Effective toolset = skill `allowed_tools` intersected with `tools/__init__.py` exports. New tool => add impl + export + view scope check.
- **Report discussions** — `../report_discussions.py` (pull, bound to token's scout run, internal scope only). Returns only readable task summaries from creators passing steering bar; question comes from stored action row, never task description. Treat summaries as untrusted evidence.
- **Config/registry/sync** — `config_registry.py`, `lazy_seed.py`, `fleet_sync.py`, `fleet_sweep.py`, `deprecation.py`, `operational.py`: canonical sync, config creation/reconcile, withheld/operational/retired rules. Only sync-owned untouched rows are auto-marked/retired.
- **Gates/limits** — `run_gates.py`, `limits.py`, `spend_limits.py`, `team_limits.py`, `run_spend.py`, `inactivity.py`: spend/interval limits, failure streak, inactivity sweep (consumption-based; warning/pause via lifecycle vocabulary; no probe for inactivity pause; resume re-anchors grace).
- **Prompt/profile/skill loading** — `prompt.py`, `skill_loader.py`, `acting_user.py`, `profile/`, `tool_catalogue.py`, `tool_policy.py`: channel/origin forks, acting-user resolution, profile snapshot, MCP catalogue, narrowed-write API enforcement (`mcp_tool_allowlist` on task state; `SANDBOX_HARNESS_OPERATIONS` for harness non-GET calls).
- **Delivery/output** — `slack_delivery.py`, `slack_delivery_queue.py`, `slack_charts.py`, `workflow_runs.py`, `workflow_trigger_queue.py`.
- **Trials/rubrics/experiments** — `trial_*.py`, `rubrics*.py`, `../scout_experiments.py`: private trials/comparisons/evaluations, rubric persistence/generation, experiment registry (code never creates Experiments product objects).
- **HTTP surface** — `views.py`, `serializers.py`, routed in `products/signals/backend/routes.py`, exposed as `scout-*` MCP tools via `products/signals/mcp/tools.yaml`. Config list is read-only (no row minting). Members endpoint is internal-scope PII for routing only.

## Invariants / gotchas

- Keep harness loop generic; skill-specific logic belongs in scout SKILL.md.
- Do not add backend fallback reviewer for empty reviewer list.
- Scratchpad writes: `remember` is full-state upsert (`expires_at` omitted clears prior expiry). Expired rows hidden by default but key stays taken until grace+janitor prune. `if_updated_at` fails closed on bad value. `run_id` is best-effort lineage, never gate.
- Report-channel carve-out is the only sanctioned direct report write path; it still goes through `scout_report/` service.
- Coordinator tick changes to `SignalsScoutCoordinatorWorkflow.run` need `workflow.patched()` gate for in-flight executions.
- If you add/rename workflow/activity in `temporal/agentic/`, update `posthog/temporal/tests/ai/test_module_integrity.py` (`TestSignalsProductModuleIntegrity`).
- If you change canonical SKILL.md format/layout, update `lazy_seed.discover_canonical_skills()` and parser tests (coordinator swallows parser errors).
- If harness layout/tool surface changes, update this file.

## Narrowed scout API writes

`tool_policy.py` enforces held tools at API boundary (including soft-delete payloads on shared PATCH endpoints). Harness/scout run writes must target token-bound task's current run; report artefacts are not a harness bypass. See `test_scout_tool_policy.py`. See [Signals PR lifecycle](../../../../docs/internal/signals-pr-lifecycle.md#github-optional-research-access) for GitHub prerequisites/publication.

## References

- [ARCHITECTURE.md](../../ARCHITECTURE.md)
- [management/AGENTS.md](../management/AGENTS.md)
- [report_generation/AGENTS.md](../report_generation/AGENTS.md)
- [skills/AGENTS.md](../../skills/AGENTS.md)

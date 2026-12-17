# Signals Report Generation

Agentic report-research flow for Signals. Exercised locally via management commands and in production by the Temporal summary workflow behind a feature flag (safety judge first, then research activity when safe).

## What lives here

- **`select_repo.py`** — picks relevant GitHub repo for signals. 0 eligible -> `None` (missing GitHub access may allow project-data-only research; with GitHub, evidence can replace target within eligible repos). 1 eligible -> returns it. Many -> sandbox agent explores candidates via `gh` (cloned against `PostHog/.github`). Output `RepoSelectionResult(repository, reason)`, persisted as `repo_selection` artefact by caller activity. Human-written selection is never replaced by agent stages. Re-promotion reuses previous artefact only when install still reaches it and source-visibility rules allow; visibility failure cannot confirm privacy. Source repository is default when eligible; ownership/routing/corrections can override. See `source_repository.py`.
- **`source_repository.py`** — derives source repo from unambiguous GitHub issue signals/`source_issue` artefacts. `source_issue_urls` are exempt from in-flight checks in prompts. Links quoted by another source exempt nothing.
- **`research.py`** — `run_multi_turn_research()` multi-turn sandbox session. Produces per-signal findings, actionability, priority (when actionable), title, short summary, optional typed impact metrics, optional charts, optional fix-verification note. `code_available=False` path omits code-history requirements and converts response to canonical `SignalFinding`. Reviewer selection uses project evidence/corrections; PR-stack planning skipped in that mode. Startup failures cross Tasks facade as `AgentStartupFailed` (`ResearchAgentStartupFailed` in caller); transient sandbox failures keep extended `ResearchSandboxUnavailable` retry budget. Only `requires_action` skips retries. Terminal failure notice is retried separately via `backend/startup_failure.py`. Keep lifecycle in caller, outside prompt flow.
- **`ownership_reviewers.py`** — matches code paths against `owners.yaml`/CODEOWNERS; suggests owners.yaml owner first. Artefact write preserves human pins/exclusions/confirmed lists.
- **`research_reviewers.py`** — validates reviewer decisions against active project members (flag `signals-research-reviewer-selection`). Returns up to 3 member UUIDs with evidence; first meets responsibility bar, others lower "want to know" bar. PR worker picks first eligible person with linked GitHub account and assignment enabled; never adds candidate outside report.
- **`team_membership.py`** — provider-neutral team membership (slug, display name, maintainer); the synced GitHub org roster read through the engineering_analytics facade is the only source behind it today, backing the `team` filter and `teams` field on `scout-members-list`. Roster can lag; slug with no rows means "not synced here", not "no such team". Failed reads degrade (filtered call returns 503).
- **`reviewer_telemetry.py`** — emits `signals_suggested_reviewers_resolved` after artefact write commits (never in-transaction). Best-effort; at-least-once; consumers read latest per `report_id`. Also emits `signals_suggested_reviewers_unresolved` when legacy resolver returns none (outcome + diagnostics).
- **Fixtures** — `fixtures/analyze_report_funnel_research_output.json`, `fixtures/insight_scene_logic_mode_property_bug.json`.

## Mental model

`run_multi_turn_research()` is the entrypoint.

- **`research`**: raw signals only; fresh findings/assessments/title/summary.
- **`update`** (re-promoted reports / `analyze_report update`): raw signals + previous `ReportResearchOutput`; matches previous findings by `signal_id`, lightly validates reusable ones, fully researches new/stale signals. Agent confirms unchanged findings/assessments via `*Update` wrapper schemas. `ReportResearchOutput` splits into `old_artefacts` and `new_artefacts`; caller persists only new ones, except human-held decisions (person's actionability stands; mid-run changed priority kept). Use `effective_*` accessors.

Recurrence: matching a resolved report or a dismissal other than `wontfix_*` can create a new report with directed `recurrence_of` link (legacy `related_to` supported for resolved parents). Parent must be resolved/fixed-claim dismissal or a reason that leaves issue open (not `wrong_repo`). Excludes parents whose latest safety judgment rejects content (read from writer DB). Prompt gets previous title/summary and, for dismissed parent, escaped dismissal reason/note as untrusted data.

Persistence stays outside `run_multi_turn_research()` in caller activity/workflow.

## Charts

Presentation may author `charts` (query nodes drawn on report body) in the same structured response as title/summary; summary can place a `chart:<id>` markdown link. Schema/bounds in `report_charts.py`. A malformed chart fails the whole run (no retry/partial parse), so guidance says drop doubtful charts. `charts` replaces the whole set on re-research. Persistence is atomic with prose: activity resolves payload, transition activity writes charts + title/summary in same `transition_to` transaction. Resolver outcomes: valid set replaces; `None` leaves column alone; invalid/explicit empty on enabled run clears. Charts are not safety-judged (derived from already-screened signals).

## Impact metrics

Optional typed `metrics` (max 6) with bounded Hoggium `InsightVizNode` wrapping live `TrendsQuery` (`EventsNode`/`ActionsNode` only). Each metric needs one output series; no breakdown/compare; <=10 sources via one formula for conversion/rate. `affected_users` = one series `math:dau`; `affected_sessions` = one series `math:unique_session`. `value`/`value_at` are optional cached fallbacks (UTC; future timestamp drops snapshot but keeps metric). Report detail executes live queries; list uses snapshot projections only. Legacy/queryless rows are redacted.

Whole-set validation in `_resolve_report_metrics_payload`. Ready/pending transition stores goal-free observations and omits queries the report access policy cannot inspect. Verification writes executable goals as `SignalReportCheck` rows; unchanged checks keep schedule/approval, revised restart unapproved. Feature flag `signals-report-metrics` (org-level, on in DEBUG) gates pipeline metric guidance; when off pipeline preserves existing metrics. Scout-authored metrics are safety-judged. Persistence atomic with prose.

## Tags and suggested prompts

- **Tags** — whole slug set from presentation. Coerced via `report_tags.coerce_report_tags` (bad tag never fails run; non-list treated as omitted). Replaces whole set atomically with prose; `None` keeps stored set.
- **Suggested prompts** — up to 3 follow-ups (`report_prompts.suggested_prompts_guidance`). Normalized/bounds-checked and judged with title/summary via `report_safety_judge.judge_suggested_prompts` before storage. Unsafe text/judge error fails report (`research_safety_judge_rejected`); unsafe/missing prompt verdict drops prompts only (`[]`) and logs. Never raises. Each pass replaces whole set atomically; no-repo branch keeps stored prompts.

## Fleet steering and research memory

`report_steering.load_research_steering` renders `pipeline:report-research` notes verbatim (untrusted) and nudges search for other note origins per named entity. Rendered only when notes exist; memory protocol rendered only when token carries `signal_scratchpad_internal:write` (derived from `oauth.grants_scratchpad_write(RESEARCH_MCP_SCOPES)`). Memory rules: entity-keyed judgments, `pattern:research:<topic>` learnings, always `expires_at`, never quote/restat unverified content, search before overwrite. Entries attributed server-side to `pipeline:report-research` via `pipeline_identity.py`. `signals_research_steering_attached` event records attachment stats.

## Local debug commands (DEBUG only)

- `python manage.py analyze_report research|update` — exercises multi-turn research/update path against synthetic signals (`update` loads fixture as previous output).
- `python manage.py select_repo [--repos ...]` — repo selection against synthetic signals.
- `python manage.py parse_sandbox_log` — extracts key sandbox events (prompts, tool calls, outputs, messages, thoughts).

## When editing this flow

- Keep summary/title separate from actionability/priority.
- If `ReportResearchOutput` shape changes, update both fixtures.
- Keep persistence out of `run_multi_turn_research()`; caller activity/workflow owns DB writes/state transitions.
- Update this file and `../management/AGENTS.md` when changing local debug commands or flow.
- Fix verification may revise only Expected impact section; preserve other sections/chart links. See [Signals PR lifecycle](../../../../docs/internal/signals-pr-lifecycle.md) for monitoring/verification timing and GitHub-optional research access.

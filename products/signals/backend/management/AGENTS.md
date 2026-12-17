# Signal Pipeline Management Commands

Local/dev commands for emitting signals, tracking processing, and inspecting results. For offline evals with mocked infra see [eval](../../eval/AGENTS.md).

## Full flow (pre-processed signals)

Always clean up before re-ingesting.

```bash
python manage.py cleanup_signals --team-id 1 --yes
python manage.py ingest_signals_json playground/signals-grouping-iterations/signals_mini.json --team-id 1
python manage.py signal_pipeline_status --team-id 1 --wait --expected-signals 3 --poll-interval 10 --json
python manage.py list_signal_reports --team-id 1 --signals --json
```

## What happens during processing

1. Temporal grouping workflow processes signals sequentially (embed, match/create report via LLM).
2. `SignalReport` rows land in Postgres; embeddings in ClickHouse `document_embeddings`.
3. When weight reaches threshold (default 1.0) and `signal_count >= signals_at_run`, summary workflow runs: safety judge first; then (flagged) repo selection + agentic research, else summarize + safety + actionability judges.
4. Terminal states: `ready` (actionable), `pending_input` (needs human judgment), `failed` (safety rejected), `potential` (not actionable, weight reset).
5. `ready` starts `signal-report-inbox-notification`. If an implementation task auto-started, notification waits for PR (bounded by `SIGNALS_INBOX_PR_NOTIFICATION_TIMEOUT_SECONDS`); if no PR opens, no notification. No auto-start task -> notify immediately.
6. `ready` reports re-promote after enough new signals (`signal_count >= signals_at_run`), reusing previous repo selection and lightly validating previous findings.

Non-`ready` reports still show with `error` and `artefacts` (judge reasoning).

## Commands (read source for full flags)

- **`ingest_report_json <fixture> --team-id N`** — seeds a pre-researched `SignalReport` (shape in `../report_generation/fixtures/`), triggers autostart, marks READY. Requires a user with autonomy opt-in and working GitHub integration; autostart needs commit authors mapped to a user whose effective priority threshold covers the report.
- **`seed_refund_test_data --team-id N`** — seeds refund/exemption matrix reports (PR today/excluded, 4 days ago/credited, last month/out of window, billing-exempt, no-PR). Re-run safe. See "Testing refunds locally" in [ARCHITECTURE.md](../../ARCHITECTURE.md).
- **`reingest_signal_report --team-id N <uuid> ...`** — deletes named reports and re-emits their signals through the active pipeline (`SignalReportReingestionWorkflow`). Full-team wipe: `reingest_team_signals --team-id 1 [--delete]`.
- **`purge_signal_reports --team-id N --report-ids ... [--soft-delete] [--execute]`** — preview/delete named reports (one team). Refuses missing/other-team/refunded ids. `--execute` queues `deleted`+cleared content for signals, tombstones report embeddings, hard-deletes in one transaction. Hard delete is last; rerun resumes. `--soft-delete` runs deletion workflow first for non-deleted rows. ClickHouse updates are async `update-signal-spend` workflows. Prints `document_embeddings` physical-delete filters (not executed).
- **`purge_signal_scratchpad --team-id N (--scout-skill X | --keys ... | --all) [--execute]`** — preview/delete scratchpad entries in one transaction; warns if matching scout is enabled or ran in last 24h. Rolls back on concurrent change. Does not cover scout run records or task run logs.
- **`select_repo [--repos owner/repo ...] [--verbose]`** — repo selection in isolation (synthetic JS SDK signals by default). Uses team GitHub integrations unless `--repos` given.
- **`run_signals_scout --team-id N --skill-name X [--skill-version N] [--repository owner/repo] [--note "..."] [--verbose]`** — one-shot headless scout run (creates `SignalScoutRun`, runs sandbox to completion). Seeds config if missing; configs default `emit=False` so findings do not reach inbox until enabled. See [scout_harness](../scout_harness/AGENTS.md), [skills](../../skills/AGENTS.md).
- **`sync_signals_scout_skills (--team-id N | --all-enabled) [--dry-run]`** — reconcile `products/signals/skills/signals-scout-*/` to team `LLMSkill` rows (same function as coordinator/runner). Reports created/updated/diverged/tombstoned/pruned.
- **`run_scout_suggestions --team-id N [--show] | --plan`** — drive suggestion scan inline (bypasses planner/cap; org must have AI data processing approved), print stored batch, or print what coordinator would dispatch.
- **`backfill_task_run_artefacts [--team-id N] [--dry-run]`** — backfills legacy `SignalReportTask` rows into `task_run` log artefacts. Idempotent; skips reports that already have matching artefact. Live paths append at run time.
- **`backfill_report_pull_requests --team-id N [--batch-size N] [--after CURSOR]`** — imports assignment ownership and legacy PR links into work artefacts/shared `SignalReportPullRequest`. Idempotent; no GitHub calls, no state change. See `docs/internal/signals-pr-lifecycle.md`.
- **`backfill_inbox_summary --team-id N [--dry-run] [--limit N] [--after CURSOR]`** — queues GitHub refresh for verified implementation PRs missing participant snapshots. Worker repairs missing merge times before checking 7-day window.
- **`backfill_report_actionability [--team-id N] [--batch-size N] [--after ID]`** — repair `latest_actionability`/`latest_already_addressed` cache from artefacts. Idempotent; writes only disagreements.
- **`backfill_inbox_sort_cache --team-id N`** — fills priority/ranking cache in locked batches. Run only after all API/workers use cache writers; keep `inbox-sort-cache` off until complete per org. See [Inbox ranking rollout](../../../../docs/internal/inbox-ranking-training.md#cached-inbox-ordering).
- **`backfill_report_inbox_state [--team-id N] [--after ID]`** — fills `has_implementation_pr`/`has_active_implementation_pr` cache. Idempotent.
- **`resume_setup_paused_operational_scouts [--apply] [--team-id N] [--max-gap-seconds S]`** — resumes operational scouts paused by older setup flow (MCP pause within seconds of `status_changed_at`). Skips withheld scouts and respects enabled-scout cap. Dry-run default.
- **`unenroll_unchosen_general_scouts [--apply] [--team-ids ...]`** — disables running `signals-scout-general` rows never chosen by a person and where setup not completed. Leaves teams that edited general skill or touched scout state. Idempotent.
- **`enable_analytics_source_for_self_driving [--apply|--revert] [--team-ids ...]`** — writes/removes enabled `analytics/anomaly_investigation` source row (alert_scope off) for self-driving projects missing it. Row alone does not start scoring; flag payload must enroll org.
- **`reactivate_pause_errored_report_checks [--apply] [--team-id N]`** — reactivates `agent` checks errored with paused-scout refusal when report still resolved and horizon not passed. Idempotent.
- **`run_personal_inbox_ranking --team-id N --user-id N [--dry-run] [--focus "..."]`** — builds one personal inbox ranking (one LLM call) and prints it. Respects `personal-inbox-ranking` flag payload (model/limits/arms/pools/tier). No build limit spent; use for single runs only. See payload/levers in source.
- **`publish_signal_filter_catalogs`** — publishes checked-in field catalogs (`../filter_catalog_seeds.py`) to instance-global tables. Unchanged catalog creates no version; rerun keeps rollout decisions.

## Scheduled personal ranking tick

`personal-inbox-ranking-tick` (Temporal, `SELF_DRIVING_TASK_QUEUE`, overlap SKIP, every `PERSONAL_INBOX_RANKING_TICK_INTERVAL_MINUTES`, default 15). Enabled by `personal-inbox-ranking` payload `tick.enabled=true` (top-level `enabled:false` stops it). Plans due member/project pairs by enrollment/activity/freshness, compares input hash before model call, spends shared/tick daily build budgets, and captures `personal inbox ranking tick` metrics. See `../personal_ranking/` and source for payload bounds and semantics.

## Tips

- Save comparisons: `list_signal_reports --json > run_baseline.json`.
- `emit_signals_from_fixture` and `emit_signals_from_llm` apply team steering keys like production; clear them for an unsteered baseline.
- Local debug commands `analyze_report`, `select_repo`, `parse_sandbox_log` are documented in [report_generation](../report_generation/AGENTS.md).

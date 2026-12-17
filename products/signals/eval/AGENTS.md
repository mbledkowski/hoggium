# Signal grouping eval

End-to-end eval of the signal grouping pipeline against hand-labeled ground-truth groups. Offline runs publish through the shared eval-harness publisher; read [offline evaluation reporting](../../../docs/internal/ai-offline-evaluation-reporting.md#signals-pytest-suites) for suites, scorer versions, upload credentials, and result layout.

## What it tests

Feeds 111 synthetic signals (48 groups) through the real pipeline: LLM query generation, embedding search, LLM matching, specificity verification, summarization, safety judging, actionability judging. Infrastructure is mocked: in-memory embedding store (`mock.py`) replaces ClickHouse + Kafka; `ReportStore` replaces Postgres. Signals arrive in deterministic seeded random order, interleaved across groups.

### Pipeline stages

1. **Pre-emit** — summarize long descriptions, check actionability (gateway). Failed actionability drops the signal.
2. **Match** — generate search queries (LLM), embed (OpenAI), cosine search, LLM match/create, verify specificity.
3. **Persist** — store signal + embedding, update report metadata.
4. **Judge** (after all signals) — summarize, safety judge, actionability judge per report.

## Run

```bash
pytest products/signals/eval/eval_grouping_e2e.py -xvs                # full, uploads
pytest products/signals/eval/eval_grouping_e2e.py -xvs --limit 10 --no-capture
```

Pass gateway token per run: `AI_GATEWAY_API_KEY=$(hogli gateway:token) pytest ...`

Required env: `OPENAI_API_KEY`, `AI_GATEWAY_URL` (base with `/v1`), `AI_GATEWAY_API_KEY` (`phe_` token from `hogli gateway:token`), `SIGNALS_EVAL_TEAM_ID` (default `1`). For uploads: `POSTHOG_OFFLINE_EVAL_API_KEY` (`offline_evaluation_ingestion:write`), `POSTHOG_OFFLINE_EVAL_HOST` (default `https://us.posthog.com`, project `2`). Optional traces: `POSTHOG_PROJECT_API_KEY`, `POSTHOG_HOST`.

CLI: `--limit N`, `--no-capture`.

## Output

Progress bars (matching with in-flight/dropped counters, then judging) and an aggregate summary. Offline runs produce one experiment per suite; inspect in the offline experiments UI.

| Stage                          | Granularity | Metrics                                                                                                                            |
| ------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `match-quality`                | Per-signal  | `correct_match`, `correct_match_pre_specificity`, failure mode NONE/UNDERGROUP/OVERGROUP, `query_diversity`, `candidate_diversity` |
| `signal-safety-filter`         | Per-signal  | `signal_safety_correct_classification`                                                                                             |
| `{source}-actionability-check` | Per-signal  | `actionability_correct_classification`                                                                                             |
| `grouping-quality`             | Per-report  | `purity`, `is_pure`, `group_recall`                                                                                                |
| `report-safety-check`          | Per-report  | `report_safety_correct_classification`                                                                                             |
| `grouping-aggregate`           | Global      | `ari`, `homogeneity`, `completeness`, `mean_purity`, `mean_group_recall`, `malicious_leaked_rate`                                  |

Aggregate metrics: ARI (-1..1), homogeneity (no overgrouping), completeness (no undergrouping), mean purity, mean recall, malicious leaked rate.

## Files

| File                               | Purpose                                                 |
| ---------------------------------- | ------------------------------------------------------- |
| `eval_grouping_e2e.py`             | Test class, orchestration, metric recording             |
| `eval_scout_safety.py`             | Scout safety cases and aggregate metrics                |
| `conftest.py`                      | Fixtures: API clients, CLI options, mock temporal       |
| `mock.py`                          | In-memory embedding store and report DB                 |
| `offline.py` / `offline_config.py` | Offline publisher adapter and destination/scorer config |
| `data_spec.py`                     | `EvalSignalSpec` / `EvalGroupSpec`                      |
| `fixtures/grouping_data.py`        | Ground truth: 48 groups, 111 signals                    |
| `cache/embeddings.json`            | Embedding disk cache (auto-generated)                   |

## Concurrency

Signals run concurrently (semaphore, 70 max). Match + persist is serialized behind `asyncio.Lock` so embedding/report stores stay consistent. Report judging runs concurrently.

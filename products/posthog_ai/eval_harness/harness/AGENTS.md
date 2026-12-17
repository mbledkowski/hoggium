# Working on the sandboxed eval harness

Read [`README.md`](README.md) first for the module map and boot sequence.
This file lists invariants that are easy to break. Breaking most of them causes a hang or a silently wrong result, not an exception.

Verify a change with `python -m products.posthog_ai.eval_harness.harness --list` before a real eval run. It imports every eval module and catches most breakage in seconds.

## Import ordering

`__main__.py` calls `setup_django()` before importing `lifecycle`. `lifecycle` pulls in everything that touches Django settings, the ORM or the `products.tasks` facade.
Everything reachable from `__main__`'s top-level imports must stay Django-free: `cli.py`, `providers.py`, `tunnels.py`, `ports.py`, `env_preflight.py`, `requirements.py`, `transcript.py`, `log_sink.py`, `django_env.py`, and [`../engines/types.py`](../engines/types.py). Keep `types.py` free of braintrust, Django and pydantic.
Port constants live in `ports.py` for this reason. After adding an import to one of those modules, check that `--list` still runs.

## Concurrency

The Braintrust knobs (`timeout`, `max_concurrency`, `QUIET_REPORTER`, `no_send_logs=True`) are applied only in `BraintrustEngine.run_experiment` ([`../engines/braintrust.py`](../engines/braintrust.py)). `_BaseEvalRun.run()` hands the engine the cases, task, scorers and metadata.

- **Never give Braintrust a `timeout`.** It wraps the whole task, including time queued on our semaphores, so it would kill cases that never started. The budget belongs in the `asyncio.wait_for` inside the slot.
- **Never let Braintrust's `max_concurrency` bind.** It is set to the case count so the harness semaphores are the only limiters.
- **Acquire `ctx.sandbox_slots` exactly once per case**, around only the sandbox-owning window. It is not reentrant, and a second acquisition deadlocks. `ctx.one_shot_slots` follows the same rules. Never hold both in one case.
- Hold `ctx.team_setup_slots` across both the demo-data clone and the optional case setup hook. Some hooks write to ClickHouse, so releasing it between phases defeats the RAM guard.
- Resolve the team-setup limit once through `HarnessOptions`. Do not read those environment variables inside a case, and do not make setup concurrency follow the sandbox limit.
- Keep scoring, log parsing and span building outside the slot.
- Every sync Django ORM call reached from async code goes through `asyncio.to_thread`. Never set `DJANGO_ALLOW_ASYNC_UNSAFE`.

## Engines

`_BaseEvalRun.run()` builds an `ExperimentSpec` and hands it to `ctx.engine.run_experiment`, which returns an engine-neutral `ExperimentResult` ([`../engines/types.py`](../engines/types.py)). `engines/registry.resolve_engine()` resolves the engine once per run. `BraintrustEngine` is the only implementation and always runs locally with `no_send_logs=True`.

Every engine owes the run base these obligations, pinned by [`../test/test_engine_conformance.py`](../test/test_engine_conformance.py):

- Never throttle or budget the task.
- Persist `hooks.metadata` mutations onto `CaseResult.metadata`.
- Turn a task exception into `CaseResult.error` (a string) and exclude that case from aggregates.
- Keep `score=None` per case and exclude it from means. `None` is "skipped", `0.0` is "failed".
- Print nothing to the shared stdout, and use a stable `project_name` for local summaries.

A new engine implements `EvalEngine` ([`../engines/base.py`](../engines/base.py)), registers in `engines/registry.py`, joins the conformance fixture list, and passes it unchanged.

## Terminal output

- `ProgressReporter` owns formatted harness messages and holds a lock, because suites run concurrently. No bare `print` in `base.py` or the run lifecycle. The same lock guards the `eval_results.jsonl` append.
- `QUIET_REPORTER` callbacks are called synchronously by `EvalAsync`. They must not be coroutines.
- `RunTranscript` owns the outer stdout/stderr tee for every real run. Terminal and transcript both end with the same unlabeled absolute transcript path, and the line before it identifies it as the full run transcript. Render the final summary after suite teardown, and call `logging.shutdown()` before `RunTranscript.finish()`. `--list` and argparse errors bypass the transcript.
- Only the final overall status says `PASS` or `FAIL`. Successful cases, experiments and suites say `DONE`. `TIMEOUT`, `ERROR` and `CRASH` keep outcome and infrastructure failures distinct.

## Suites

Suites are found by convention: any coroutine named `eval_*` in a file `eval_*.py` under `products/posthog_ai/evals/` or `products/<product>/evals/`. A suite takes `ctx: EvalContext` and returns `None`.

A module sets `SUITE_KIND` (`requirements.SuiteKind`). Absent means sandboxed. The kind selects the infrastructure (`requirements.INFRA_BY_KIND`) and the env models for preflight (`env_preflight.ENV_MODELS_BY_KIND`). An under-declared kind fails loudly when the runner narrows the `EvalContext` fields its infra never populated.

Suites do not return their Braintrust result. `base.py` passes the summary to the reporter via `record_summary`, the only path by which the final table and JSONL export see per-scorer scores.

A crashing suite must not take down the others. `lifecycle._run_suite` catches `Exception` per suite, and the run exits non-zero at the end. Do not widen it to `BaseException`, which would swallow `CancelledError` and `KeyboardInterrupt`.

## Scorers

`base.py` adds `ExitCodeZero` to every experiment. Suites must not declare it, and the constructor rejects a duplicate.

Every scorer implements exactly one branch, never both `_run_eval_sync` and `_run_eval_async`. `EvalAsync` always dispatches through `eval_async`, and the base `Scorer._run_eval_async` already delegates to `_run_eval_sync`.

- Deterministic scorers subclass `Scorer` and implement `_run_eval_sync` only.
- LLM judges subclass `scorers.JudgedScorer` and implement `_prepare` only. `AsyncOnlyScorerMixin` makes the unused sync branch raise.
- Async-only classes that subclass `Scorer` directly (`TracedScorer`, hybrids like `DuplicateUniqueFlagKey`) need `AsyncOnlyScorerMixin` first in their bases. It satisfies the abstract `_run_eval_sync`.

## Teardown

Bootstrap registers teardown on an `ExitStack` as each resource starts, so a halfway failure still unwinds. `atexit` hooks and the subprocess manager's signal handlers cover Ctrl-C.

After any change, a Ctrl-C mid-run must leave no listeners on 18000 / 18080 / 18787 / 18788 / 15051 / 15052 / 13001, no `task-sandbox-*` containers, no Temporal dev server, and no Tailscale Funnel mappings on 443 / 8443 / 10000.

A case can own a sandbox the harness never created: a notebook python or duckdb cell provisions a kernel through the notebook Temporal workflow. Nothing upstream reclaims it. `kernel_sandboxes.release_kernels` does, at startup (rows from an interrupted run survive in the reused test database), per case inside the sandbox slot, and at the end of the run. It is team-scoped per case and unscoped for the sweeps. That is safe only because the eval test database holds nothing but this harness's teams. Keep those calls on the stack that holds the provider settings overrides.

Three layers tear down a case's sandbox:

- Every case signals its `ProcessTaskWorkflow` with a terminal status and waits for the result, which includes `cleanup_sandbox`.
- If the workflow does not finish within the grace period, the runner cancels it and waits once more. An otherwise successful case then becomes an infrastructure error. Existing failures and timeouts keep their outcome.
- `provider.cleanup_case(task_id)` is the per-case safety net.

`provider.cleanup()` runs through the `ExitStack` and `atexit`. It sweeps only this run's tasks (registered via `provider.register_task`), by container name on Docker and by `task_id` tag on Modal. It never reaps a dev-stack sandbox or a concurrent eval run.

## Providers

Provider differences belong in `providers.py`. Add a `SandboxProviderStrategy` method, not an `if provider == "docker"` branch in `lifecycle.py`. Per-case teardown (`cleanup_case`) is one such method.

`preflight()` must catch a missing prerequisite before any infrastructure boots, and its message must say how to fix it (for example a stopped or unauthenticated Tailscale daemon).

Settings that are cached at first use must be set in the environment before `django.setup()`. `__main__` does this, not the async-phase `override_settings`:

- `SANDBOX_PROVIDER`: `products.tasks` caches the sandbox class at its first access. `.env` ships `SANDBOX_PROVIDER=docker`, so setting it late made a `--provider modal` run cache `DockerSandbox`. Modal evals use the `MODAL_EVALS` backend, pinned to the `posthog-sandbox-evals` Modal app.
- `PERSONHOG_ADDR`: the personhog client is a cached singleton. It points at the harness router on 15052, which shields the run from a dev `.env` value that would hit the dev persons DB.
- `FEATURE_FLAGS_SERVICE_URL` and `INTERNAL_REQUEST_TOKEN`: they point flag evaluation at the harness feature-flags service on 13001, with a token generated per run.
- `SELF_CAPTURE=0`: the ASGI app must not re-enable the global SDK with the local personal API key. Eval trace emission uses the harness's explicit regional client.

`__main__` loads the repo-root `.env` via `env_preflight.load_env_file()` before `django.setup()`, never overriding variables already exported. It is a stdlib parser because hogli's line-based parser cannot decode quoted PEM keys. `products/signals/eval/conftest.py` reuses it, so keep it dependency-free. The explicit assignments above come after the load and win.

`env_preflight.validate_eval_env()` validates required variables at the top of `lifecycle.run()`. Add new hard env requirements to the per-kind env models there (`SandboxEvalEnv`, `OneShotEvalEnv`) or to an engine's `required_env()`. Do not scatter ad-hoc checks through bootstrap.

## pytest

This tree is not pytest. Do not add a `conftest.py` here and do not import `pytest` in harness or eval modules. The harness unit tests live in [`../test/`](../test/). Suite files under `evals/` are never collected by pytest.

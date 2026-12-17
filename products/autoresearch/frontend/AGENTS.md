# Frontend

Three scenes behind the `autoresearch` feature flag: list (`/autoresearch`), create (`/autoresearch/new`), and detail (`/autoresearch/:id`). Follow `frontend/src/AGENTS.md` for shared frontend rules (LemonUI vs quill, kea logics, generated types, Tailwind, container queries) and invoke `/writing-user-facing-copy` before adding or editing visible copy.

## Registration and codegen

- **Scene registration:** register scenes, routes, and URLs in `../manifest.tsx`. Never edit `frontend/src/products.tsx` (`pnpm build:products` overwrites it). Add only `Scene` enum entries to `frontend/src/scenes/sceneTypes.ts`.
- **Generated API client:** never hand-edit `generated/`. Change serializers in `../backend/presentation/views/serializers.py` and run `hogli build:openapi` (commit the output; CI checks drift).
- **Tab URL compatibility:** `autoresearchPipelineLogic.ts` maps legacy `?tab=` query keys onto the four current tabs so saved links keep opening. Keep those mappings intact.

## In-flight training state

The backend writes training progress in two phases:

- `AutoresearchIteration` rows land **live** during the run.
- `AutoresearchTrainingRun.iteration_count`, `best_holdout_score`, and the champion `AutoresearchModel` land **only at completion**.

A healthy in-flight run shows `0/5` on the counter while iteration rows already exist and no champion exists yet. Drive live progress from iteration rows, not `iteration_count`, and treat a missing champion during `bootstrapping` or `running` as normal rather than an empty state.

## Autoresearch-specific conventions

- **Terminology:** user-facing copy must say **"model"** (`New model`, `Delete model`, `Model paused`). Keep **"pipeline"** strictly in internal code symbols and backend references; never show it in UI copy.
- **Double-submit guards on expensive actions:** every network action (`train`, `score`, `archive`, `pause`, `resume`, budget/schedule saves) must disable via `loading` / `disabledReason` and reset on both success and error. Firing `train` twice launches two paid sandbox runs.
- **Frozen telemetry contract:** existing `autoresearch ...` `posthog.capture` event names, their property keys/values, and `data-attr` values are API contracts powering product insights. Never rename existing events or properties; follow the existing `autoresearch model ...` / `autoresearch agent research ...` naming when adding new ones.

## Create form: population, validation, and templates

- **Explicit population required:** a custom model starts with no population until the user chooses an event-based population or "All identified users". Until chosen, validation does not run, Start training stays disabled, and Save as draft shows an error.
- **Validation error handling:**
  - `error_code === 'too_expensive'` (common for "All identified users" on high-volume teams): point to the population picker, offer no Retry.
  - `error_code === 'invalid_definition'`: offer no Retry.
  - `error_code === 'unavailable'`: offer Retry.
  - HTTP 400 from validate (for example, an action matching `autoresearch_prediction`): server refusal, not an outage; display the reason (under the target picker for target errors, else in readiness panel) with no Retry. `frontend/src/initKea.ts` suppresses exception reporting for these 400s.
- **Draft first-run check:** a draft saved without a passing validation runs `firstRunCheck.ts` (shared by list cards and the detail scene) before its first training run, asking confirmation if the check fails.
- **Templates:** selecting a template calls `resolve-template` and populates the same `newPipeline` form used for custom models. Semantic population specs sit in `inference_population_kind` / `training_population_kind` and merge with property filters on submit. Changing target or horizon re-resolves the template; name and training lookback follow the template only until user-edited. Templates support event targets only, so hide actions in the target picker while a template is active.

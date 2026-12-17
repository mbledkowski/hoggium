# Presentation API

DRF viewsets (`views/views.py`) and serializers (`views/serializers.py`), registered pipeline-first in `../routes.py` under `project_autoresearch_*`.

Serializers drive three surfaces: the REST API, generated frontend TypeScript (`../../frontend/generated/`), and the MCP tools in `../../mcp/tools.yaml`. Write clear `help_text` and `@extend_schema` annotations because training agents rely on them directly.

## Viewsets and access control

- **Scope classification is mandatory:** every viewset sets `scope_object = "autoresearch"`, `AutoresearchAccessPermission` (`../access.py`), and explicit `scope_object_read_actions` / `scope_object_write_actions`. **Add every new `@action` to one of those two lists**; omitting it creates a silent permissions bug.
- **`train` gate:** calls `access_refusal()` (`../access.py`, shared with sweep kickoff) and returns 403 `organization_deactivated` for deactivated orgs, since session auth bypasses `ActiveOrganizationPermission`.
- **Sandbox-blocked actions:** `PATCH limits` (`update_limits`, which sets/clears the project spend cap and returns 400 above ceiling or for other limits) and `AutoresearchTrainingRunViewSet.stop` (`../training/stop.py`) both return 403 to sandbox requests, including the training agent.
- **Target validation (`resolve_target()` in `views/serializers.py`):** refuses `autoresearch_prediction` and any action with a step matching it, because labeling and validation exclude that event everywhere.
- **Read-only viewsets:** `AutoresearchModelViewSet` and `AutoresearchRunViewSet` are read-only.

## Agent write surface (`AutoresearchTrainingRunViewSet`)

During a run, the sandbox agent authenticates as an API client against `iterations`, `materialize-features`, `complete`, `artifacts`, `artifacts/upload`, `artifacts/get`, `artifacts/delete`, and `history`.

- **Treat all agent payloads as untrusted:** validate SQL via `../training/recipe_validation.py` on `iterations`, and paths/sizes via `normalize_artifact_path()` / `MAX_ARTIFACT_BYTES` (`../training/artifacts.py`) plus `MAX_BUNDLE_FILES` on `artifacts/upload`. Reserve `model.pkl` for framework fitting.
- **Write surface locks on completion:** `iterations`, `materialize-features`, `complete`, `artifacts/upload`, and `artifacts/delete` require `RUNNING` (or `PENDING` for `complete`) and take the run row lock shared with completion so bundles freeze once validated. Artifact reads stay open. `iterations` also refuses new `iteration_number` values past `iteration_budget`.
- **Pipeline-scoped URLs:** nested writes reject a run id belonging to another pipeline with 404.
- **Baseline constraint:** `iterations` accepts `baseline_of_model` only when it matches the current champion and on at most one iteration per run.
- **No agent-picked champion:** `complete` triggers `complete_training_run()` in `../training/promotion.py` (read [Training](../training/AGENTS.md) before changing promotion).
- **Forward-only suggestions:** `AutoresearchSuggestionViewSet.respond` rejects backward status moves (`queued` -> `picked_up` -> `acted_on` / `dismissed`). `acted_on` requires a linked iteration (`parent_suggestion`); `dismissed` requires a reason. Repeating the current status only updates the note.
- **Sandbox-scoped materialization:** `materialize-features` verifies the sandbox belongs to the training run, writes each request to its own directory to prevent overlap races, requires `query:read` on scoped tokens, and applies ClickHouse throttles.
- **MCP outage symptom:** a run failing with `"Agent recorded no iterations before the run ended."` usually means the sandbox could not reach these MCP endpoints.

## Schema and codegen rules

- **Declare mismatched response schemas explicitly:** drf-spectacular infers responses from `get_serializer_class()`. When an endpoint validates with a write serializer and returns a read serializer (like `create`, pinned with `@extend_schema(responses={201: AutoresearchPipelineSerializer})`), declare `responses=` explicitly. Otherwise OpenAPI emits the write type and breaks downstream frontend/MCP TypeScript codegen (read [MCP](../../mcp/AGENTS.md) for `enrich_url` checks).
- **Regenerate after serializer changes:** run `hogli build:openapi` and commit updated files under `../../frontend/generated/` and `services/mcp/`. Never hand-edit generated files; CI fails on drift.

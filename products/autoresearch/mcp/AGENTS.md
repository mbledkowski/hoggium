# MCP tools

The `autoresearch-*` surface in `tools.yaml` (`category: Autoresearch`, `feature: autoresearch`, `url_prefix: /autoresearch`), backed by `../backend/presentation/views/views.py` and generated into `services/mcp/src/tools/generated/autoresearch.ts` and `services/mcp/src/generated/autoresearch/api.ts`.

During training, the sandbox agent has **no other write path** than these tools. Treat tool descriptions as executable contracts.

## Hard constraints and commands

- **25-tool cap:** `tools.yaml` must stay at **25 or fewer enabled tools**. Above 25, the exec tool's compact domain index splits into sub-domains and overflows the claude.ai registry cap (guarded by `services/mcp/tests/unit/instructions-formatter-snapshot.test.ts`). Enabling a new tool requires disabling another.
- **Opt-in scaffolding:** new endpoints are not exposed automatically. List missing operations with:
  ```bash
  pnpm --filter=@hoggium/mcp run scaffold-yaml -- --candidates --product autoresearch
  ```
  Add one with `--add <operationId>`. Keep disabled tools in `tools.yaml` with a `disabled_reason` (otherwise sync removes them).
- **Typecheck and commit generated files:** after editing `tools.yaml` or serializers, regenerate and run `pnpm --filter=@hoggium/mcp run typecheck`. Commit generated files; CI checks drift.
- **Scope parity:** `scopes` in `tools.yaml` must include `autoresearch:read` / `autoresearch:write` plus every extra scope in the endpoint's `required_scopes` (such as `query:read` or `person:write`). MCP hides tools whose scopes the caller's token lacks.

## Tool surfaces and deliberate exclusions

- **Agent-facing (`AutoresearchTrainingRunViewSet`):** `iterations-create`, `materialize-features`, `artifacts-upload-create`, `artifacts-get-create`, `artifacts-retrieve`, `complete-create`, `history`. Descriptions must spell out server contracts (for example, `feature_sql` must be a read-only `SELECT` keyed on `person_id`).
- **External (bring-your-own) agents:** open runs via `autoresearch-training-runs-create` (refused from sandboxes) and pull data with `execute-sql` instead of `materialize-features`.
- **Cross-run memory:** training agents call `autoresearch-models-list` and `autoresearch-training-runs-history` across sibling pipelines to reuse prior champion recipes. Do not disable or narrow read tools casually.
- **User-facing and deliberate exclusions:**
  - **Pipeline lifecycle (`archive`, `pause`, `resume`) stays disabled:** pipeline lifecycle stays in the UI, not MCP.
  - **`autoresearch-training-runs-stop-create` stays disabled:** route exists, disabled to stay within the 25-tool cap.
  - **Duplicative tools stay disabled:** `suggestions-retrieve`, `templates-list` (replaced by `resolve-template-create`, which lists all template keys), `validate-online-create`, `artifacts-delete-create`, and `limits-retrieve` (`limits-partial-update` returns all limits and usage).
  - **`autoresearch-limits-partial-update`:** marked `destructive` (clearing the cap allows spending up to staff ceiling); endpoint returns 403 to sandbox requests.
  - **`autoresearch-score-create`:** requires `person:write`, so sandbox tokens (`TRAINING_MCP_SCOPES`) never see it.
  - **`autoresearch-partial-update`:** requires `person:write` and is marked `destructive` because disabling `write_person_property` triggers property removal across scored persons.

## Descriptions and `enrich_url` contract

- **Prefer serializer `help_text`:** improve `../backend/presentation/views/serializers.py` before bloating `tools.yaml` so generated frontend types and MCP schemas both improve (read [Presentation API](../backend/presentation/AGENTS.md) when editing serializers).
- **Write self-contained descriptions:** name prerequisite calls, mutual exclusions (such as `target_event` vs `target_definition`), next calls, and failure modes.
- **`enrich_url` requires a matching response schema:** `enrich_url: '{id}'` generates code reading `result.id`. Ensure the viewset's OpenAPI response schema (`@extend_schema(responses=...)`) declares every interpolated field; fix mismatches on the viewset and regenerate rather than patching generated TS.

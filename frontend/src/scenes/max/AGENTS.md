# Hoggium AI scene - agent guide

This scene hosts Hoggium AI and two runtimes, chosen per conversation by `conversation.agent_runtime` (`'langgraph' | 'sandbox'`):

- `langgraph` - legacy, frozen.
- `sandbox` - new (Claude Code/Codex agent-server over SSE). New work goes here.

> Naming: user-facing product is **Hoggium AI** (was "Max"). Use "Hoggium AI" in user-facing copy. Keep existing internal identifiers (`Max*`, `MaxUIContext`, `maxThreadLogic`, `maxContextLogic`, "Max Context") - do not mass-rename. Do not add fresh "Max" branding in copy.

> For Max Context (how scenes expose dashboards/insights/events to the assistant), see [`README.md`](./README.md).

## 1. Legacy vs new runtime

| Concern           | `langgraph` (legacy, frozen)                                       | `sandbox` (new)                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime flag      | `agent_runtime === 'langgraph'`                                    | `agent_runtime === 'sandbox'`                                                                                                                                                         |
| Stream logic      | `maxThreadLogic.tsx`                                               | `runStreamLogic` (SSE, `products/posthog_ai/frontend/logics/`)                                                                                                                        |
| Activity renderer | `components/Activity/LangGraphActivity.tsx`                        | `RunActivity` (`products/posthog_ai/frontend/components/`)                                                                                                                            |
| Thread renderer   | `Thread.tsx` default path                                          | `Thread.tsx` binds surface `ThreadView`                                                                                                                                               |
| Context shape     | rich `MaxUIContext` (full objects)                                 | flat `AttachedContext` (typed refs, agent fetches)                                                                                                                                    |
| Approvals         | `DangerousOperationApprovalCard.tsx` / `approvalOperationUtils.ts` | surface `PermissionInput` / `QuestionInput`                                                                                                                                           |
| Tool widgets      | `messages/` (LangGraph presenters)                                 | surface `toolRegistry`; central `frontend/src/posthogAiToolRenderers.ts` manifest combines product-owned declarations before rendering. Max consumes widgets, does not register them. |

### Rule: do not extend the LangGraph path unless explicitly asked

New behavior (tools, context types, UI affordances) goes on the sandbox path. LangGraph is slated for removal once sandbox reaches parity.

- Allowed: bugfixes that keep existing LangGraph conversations working.
- Allowed: quill skin of LangGraph thread/composer behind `phai-quill` or `today-rail-nav` (`Thread.tsx`, `QuillQuestionInput.tsx`, `Quill*` siblings in `components/` and `messages/quill/`) - view-only forks sharing behavior via `useQuestionInput`, `useModeSelector`, `useAnswerRating` and shared presenters. A presenter with both skins switches on `useQuillThread()` at top; quill body goes in `messages/quill/`. Code outside thread context (composer, `Intro`, suggestion badges) switches on `useThreadSkin()` from `api/logics` (not `api/primitives`, homepage composer loads eagerly).
- Not allowed: net-new capability on LangGraph path, new `MaxUIContext` fields for sandbox features (use `AttachedContext`), or new MaxTools.

If a task truly needs LangGraph extension, confirm intent before touching `maxThreadLogic.tsx`, `LangGraphActivity.tsx`, `max-constants.tsx` (`EnhancedToolCall`), the `MaxUIContext` half of `maxContextLogic.ts`, or `messages/`.

## 2. Sandbox architecture

Sandbox runtime heart (`runStreamLogic`: SSE connection, append-only `log`, pure `foldLogToThread`, permission routing) and its conventions (logic-not-component, runtime-agnostic plain-props UI, atomic memoized leaves, pure projection) are documented in `products/posthog_ai/frontend/AGENTS.md`. Read it before touching the surface.

Max-specific sandbox binding stays here: `Thread.tsx` branches on `conversation.agent_runtime` and, for sandbox, binds `runStreamLogic` (keyed by conversation id) and renders surface `ThreadView` with resolved props - never parse wire frames in a Max component.

## 3. Sandbox surface lives in `products/posthog_ai/frontend`

The conversation-agnostic run surface (stream logic, thread/tool/permission/composer components, policy, wire types) is the composable Hoggium AI agent-run library at `products/posthog_ai/frontend`, consumed via tiered `api/<module>` facade (`api/readableRun`, `api/runSurface`, `api/primitives`, `api/logics`, `api/types`, `api/tools` - no root barrel; pick narrowest tier). See that directory's `README.md` and `AGENTS.md` for API/layout/rules. It must never import `scenes/max`.

Stays in `scenes/max`: conversation orchestration (`maxLogic`, `maxThreadLogic`, `maxGlobalLogic`), Max Context subsystem, slash commands, `useMaxTool`/`MaxTool`, feedback/ratings, and frozen LangGraph path (including `messages/*` presenters). Product tool renderers (insight, dashboard, recordings, notebook, query) live in `products/posthog_ai/frontend/components/tool/widgets`; error tracking and replay vision own widget families under their products. Error tracking contributes a declaration list to the central manifest; replay vision has no declaration yet (LangGraph path only until added). Max LangGraph path consumes heavier ones via `api/dataWidgets` and error-tracking/replay-vision widgets directly from owning products.

## 4. Where do I add X?

- New thread-item type: `products/posthog_ai/frontend/types/streamTypes.ts` (`ThreadItem` union), handle in `foldLogToThread`, add memoized leaf renderer wired into `ThreadView`/`ThreadRow`.
- New permission affordance / auto-approval rule: `products/posthog_ai/frontend/policy/toolPolicy.ts`, then surface through `PermissionInput`.
- New stream telemetry: guarded `posthog.capture` in relevant `runStreamLogic` listener (fire-once, suppressed on replay).
- New product tool renderer: owning product frontend + declare in `products/<product>/frontend/posthogAiToolRenderers.tsx` (central manifest makes it available before any scene renders).
- New context the agent should see: register from owning product via surface context seam (`useAttachedContext` / `AttachedContextProvider` / `attachedContextLogic.registerContext`, see `products/posthog_ai/frontend/AGENTS.md` section 3). Not `MaxUIContext`, no new legacy-store fields. `maxThreadLogic` sandbox send merges seam items into `attached_context` (bridge deleted with `scenes/max`).
- UI reacting to agent calling a tool (sandbox): subscribe via `useToolStreamListener` / `toolStreamEventsLogic` (resolved tool names, replay suppressed by default). Legacy `useMaxTool` `callback` fires on LangGraph only.

## 5. Don'ts

- Don't extend LangGraph runtime unless explicitly asked.
- Don't parse wire frames or hold SSE state inside a component.
- Don't mutate thread/invocation state from a listener - derive it in projection.
- Don't add `MaxUIContext` fields for a sandbox feature - use `AttachedContext`.
- Don't subscribe to all sandbox selectors when you need one.
- Don't big-bang-move files on the active branch.

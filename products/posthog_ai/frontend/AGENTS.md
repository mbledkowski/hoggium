# Hoggium AI agent-run surface: frontend guide

This directory is the composable agent-run UI: a conversation-agnostic library that renders and drives an agent run (streamed thread, tool cards, approvals, composer). The Max scene (`frontend/src/scenes/max`) and the signals inbox consume it. The standalone runner scene (`TaskTracker`, route `/tasks`) lives under `scenes/`.

"Sandbox" in this code means the agent runtime (`agent_runtime === 'sandbox'`), a real domain term.

Read [`README.md`](./README.md) for the consumer decision table and recipes.

## 1. The public API is the `api/<module>` facade

External consumers import from `api/<module>`, never from deep paths (`components/...`, `logics/...`). Internal files move freely behind it. Pick the lowest tier that does the job.

| Tier                           | Module                                              | Contents                                                                                                                              |
| ------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **1 - Prepackaged surfaces**   | `api/readableRun` + `api/runSurface` + `api/runner` | `ReadonlyRunSurface` (lazy read-only embed), `RunSurface` compound (eager, custom layouts), `EmbeddedRunner` (lazy TaskTracker)       |
| **2 - Compound primitives**    | `api/primitives` + `api/composer`                   | `Thread` + atoms, `ThreadView`, `RunLogSkeleton`, activity primitives, message presenters, permission/question surfaces, `Composer.*` |
| **3 - Headless logic + types** | `api/logics` + `api/types`                          | `runStreamLogic`, `runInteractionLogic`, status and thinking helpers, context hooks, tool-event bus, folded-thread and tool types     |
| **4 - Extension seam**         | `api/tools`                                         | `toolRegistry`, `lookupToolRenderer`, `GenericMcpToolRenderer`, `DataToolRow`, `ToolActivity`, `FilePath`, diff helpers               |

Rules:

- The split follows dependency and side-effect boundaries, which preserves code-splitting. The tool registry initializes at module load, and that side effect is not tree-shaken. Keep it isolated in `api/tools`. Keep `api/logics` + `api/types` free of components and the registry. The two hooks there import `react` and `kea` only.
- There is no root `index.ts` barrel, on purpose. Add new exports to the matching tier module.
- `api/readableRun` is light. It reaches the heavy `RunSurface` chunk only through a dynamic `import()`. Use it for secondary panels (inbox detail views).
- `api/runSurface` is eager. Import it only from an already route-split scene or a lazy layout module. `RunSurface.Composer` owns prompt-vs-composer precedence (a pending approval or question replaces the composer) and takes the composer UI as `children`. There is no default layout.
- `api/runner` (`EmbeddedRunner`) selects a task with `taskId`. The AI scene reads `/ai?task=<id>`. Never route an embedded selection to `/tasks/:id`, because that moves the user out of the host.
- The app shell owns the small AI state it reads on every page, in `frontend/src/layout/ai/`: `runnerPanelLogic`, `attachedContextLogic`, `attachedContext`. These files import only `kea` and pure types. The shell must not import this product. Never move a stream, interaction or task logic there.

## 2. Coupling boundary: couples to tasks runs, never to Max

The surface couples to the tasks run API by design (`products/tasks/frontend/generated/api`). It must stay free of the Max scene and conversation orchestration. Do not import `scenes/max/*`, `maxThreadLogic`, `maxContextLogic`, `MaxUIContext`, or the conversations API under `products/posthog_ai/frontend`. Max is a consumer.

- `runStreamLogic` keys on a generic `streamKey` (conversation id for Max, run or task id for a task viewer). No Max-specific branching.
- Tool declarations load through the central manifest `frontend/src/posthogAiToolRenderers.ts`: one import and spread per product list. Shared data widgets (insights, dashboards, recordings, notebooks, query) live in `components/tool/widgets/`. Error tracking, replay vision and CDP own their declarations in their own products.
- Declaration modules use type-only contract imports from `api/tools`. Never import the runtime facade, scenes or broad component barrels there.
- The registry initializes once. `toolRegistry.lookup` and `lookupToolRenderer` are synchronous. Runtime registration is not supported.
- `PermissionPreview` takes `PermissionPreviewProps` (`request`, `fallback`) and returns the fallback when mounted state is unavailable, mismatched or unchanged. It must not mount or fetch the product scene. `PermissionInput` isolates lazy loading and render errors with evidence fallbacks. Approval controls stay outside both boundaries. The error boundary resets for a new permission request.
- If Max needs something the surface does not express generically, lift it to a generic prop or selector here and have Max adapt. Example: `RecordingsWidget` takes an optional `onAcceptFilters` prop.
- Grep gate: `grep -rE "scenes/max|maxThreadLogic|MaxUIContext" products/posthog_ai/frontend` must find no imports.

## 3. Streaming architecture (`logics/runStreamLogic.ts`)

- **SSE connection.** A `fetch` body reader feeds `eventsource-parser`. A reconnect resumes after the last Redis stream id via `Last-Event-ID` (capped backoff and cumulative cap). Connection state (the `stream-end` sentinel, resume cursor, proxy token budget) belongs to one connection. Every `openSseForRun` starts it fresh. Drop the cursor when the opened run differs from the one it came from.
- **A send never revives a dead stream.** After `stream-end`, the run's Redis stream holds a completion entry and refuses writes, so only a successor run carries the next turn. `sseStatus: 'error'` covers a failed history bootstrap as well as an exhausted reconnect budget. A bootstrap failure has already dropped buffered frames whose ids advanced the cursor. A reopen inherits the spent reconnect budgets, so its first drop gives up at once. User-initiated recovery needs its own action, its own budgets and a log-completeness precondition.
- **The ordered, append-only `log` is the single source of truth.** Every wire frame, plus a few synthetic client entries, is appended, never keyed or deduped. One exception: superseded `tool_call_update` frames merge field-wise per `toolCallId` (`appendToRunLog`). Each update carries the full accumulated `rawOutput`/`content`, so keeping all of them would balloon memory.
- **Pure projection.** `foldLogToThread(entries) -> { threadItems, toolInvocations }`, memoized on `log` identity.
- Wire types (`types/wireTypes`) are loosely typed. Guard at the parse boundary and never assume a field is present.
- **Permissions:** parse (`parsePermissionRequestFrame`), route (`policy/toolPolicy` auto-approves built-ins and read-only `exec`, else shows a card), answer (`respondToPermission`), resolve (pin the id so a reconnect replay cannot re-surface it).

**Context injection (`~/layout/ai/attachedContextLogic`, shell-owned).** A global registry of on-screen context.

- A provider is a mounted `useAttachedContext` hook, an `AttachedContextProvider` component, or a kea logic that registers via `cache.disposables` (`registerContext(providerId, items)` on setup, `deregisterContext` on cleanup, with `pauseOnPageHidden: false` so sends while the tab is hidden keep the context).
- `AttachedContextItem.type` is an arbitrary string, never an enumerated union. `contextItems` dedupes by `${type}:${key ?? value}`.
- Send paths (`runInteractionLogic.sendNow`/`startNewRun`, `taskTrackerSceneLogic.submitNewTask`) wrap the message with `wrapWithPosthogContext` (`utils/posthogContextBlock.ts`): `<posthog_trusted_context>` for `type: 'instructions'` items, `<posthog_untrusted_context>` for everything else (data that can embed user text, behind hardening prose). The block is invisible to the user. The live echo carries raw text, and `unwrapUserMessageContent` strips every leading block on history replay, including the legacy `<posthog_context>` wrapper. Stripping works on tags, not body.
- Context already sent in the task's resume chain is pruned by two task-keyed layers: `sentContextKeysByTask` (in memory, covers the send-to-echo window) and `seenContextLinesByTask` (durable, filled by `runStreamLogic.ingestAcpFrame` from persisted or echoed user messages; matches the backend's `prune_repeated_entity_refs`). `text` items are never deduped.
- **A chat's visible context is frozen when it starts.** `logics/chatContextLogic.ts`, keyed by task, defines what is in a chat. A new chat shows and sends `contextItems` plus its picks. A started chat shows its saved chips (`chatChipsByTask`) plus its picks, and sends those picks plus the `hidden` items, which follow the current page. Every send path takes items from `chatSendItems` and reports delivery with `contextDelivered(taskId, items, fromNewChat)`. `chatChipsByTask` persists in `localStorage`, so a stored chip keeps only references and labels, never `value` or `previewHtml`. Removing a chip from a started chat also stops the hidden items in its `dismissGroup` (`removedGroupsByTask`).
- **User picks** (`logics/contextPickerLogic.ts`, `components/composer/AttachedContextBar.tsx`): the composer @-affordance. Picks are flat refs stored in `attachedContextLogic.pickedByChat`, never providers, so they never appear in `contextItems`. `dismissContext(key)` survives provider re-registration (the scene bridge upserts on every scene read, and a closed chip must not resurrect).

**Tool-stream events (`logics/toolStreamEventsLogic.ts`).** A global bus that `runStreamLogic` publishes tool-call lifecycle events to (`phase: started/updated/completed/failed`), with `toolName` resolved via `toolResolver`. Subscribe with `useToolStreamListener({ tools, onEvent })` or by listening to `toolStreamEventsLogic.actionTypes.emitToolEvent`. Replay events are suppressed unless `includeReplay` is set, so a reload does not re-trigger UI reactions. For exec-wrapped tools the resolved name may be `__posthog_exec_unknown__` at `started` and is reliable by `completed`. The bus also publishes turn-complete and run-terminal events. A throwing listener is captured and never breaks ingestion.

## 4. Conventions

- Logic goes in the logic, never in a component. Wire parsing, log folding, SSE, telemetry and permission routing belong in `runStreamLogic` or a `policy/` sibling.
- Render components take plain props (`ThreadItem`, `ToolInvocation`, `PermissionRequestRecord`). They know nothing about langgraph, sandbox or the conversation.
- One responsibility per component. Use small memoized leaf presenters keyed by the stable item `id`.
- `threadItems` re-projects on every appended frame. Use `React.memo`, `useMemo`, `useCallback`, and narrow selectors.
- `foldLogToThread` stays pure and deterministic. Item ids stay stable across re-folds. Listeners fire only side effects, each with a fire-once guard, suppressed on `source: 'replay'`.
- **A shared presenter renders in both thread skins.** `ThreadView`'s `skin` prop (`'lemon' | 'quill'`) sets `ThreadSkinContext`. `quill` is the Desktop chat layout, behind the `phai-quill` flag (and `today-rail-nav`). Skin-aware presenters read `useQuillThread()` and dispatch to their `components/quill/` skin at the top. Behavior both skins need (open state, windowing, ratings) lives in a shared hook (`useActivityDisclosure`, `useActivityGroup`, `useTurnRating`). Tool renderers never branch on skin. A thread `ThreadView` does not render (Max's legacy thread) enters through `QuillThreadSkin` with `QuillHumanBubble`/`QuillAssistantBubble`. A story or test pins a skin with `ThreadSkinOverrideContext`.
- Grouping is the one rule that differs by skin. The lemon thread folds every activity run (`groupThreadActivity`). The quill thread folds only runs of two or more calls (`groupToolRuns`). A registry entry marked `pinned` (plan, question) never folds. A `keepVisible` widget result folds in quill, except the last finished call of a closed run. `task_summary_update` never counts as that last call, because the agent calls it after every chart.
- **A tool card is two header lines plus an accordion.** Every tool renderer wraps its content in `ToolActivity`, which shows `title` and `subtitle` (the one salient input). Put all other presentable output (parsed output, lists, file contents, diffs) in the collapsible `body`, which auto-expands while the tool runs and collapses on completion. Use the always-visible `children` only for interactive payloads that are useless collapsed (for example the `AskUserQuestion` recap).

## 5. Layout

- `api/`: the public facade, one file per module in section 1.
- `components/`: `RunSurfaceImpl` (heavy chunk), `ReadonlyRunSurfaceImpl` and its lazy wrapper, `RunLogSkeleton`, `Thread`, `composer/`, `quill/` (quill skin), `tool/` (registry, renderers, `widgets/`).
- `hooks/`: mount-scoped wrappers over the logics.
- `logics/`: stream, interaction, context and tool-event logics, plus the tasks data logics.
- `policy/`, `types/` (`streamTypes`, `wireTypes`, `toolTypes`, `taskTypes`), `messages/`, `utils/`, `lib/`.
- `scenes/`: standalone scenes registered via `../manifest.tsx` (`TaskTracker`).
- `generated/`: auto-generated API types. Do not edit by hand.

## 6. Replacement-readiness

This surface is the intended replacement for Max's legacy LangGraph thread.

- The new-vs-legacy switch is a consumer concern. Max routes `conversation.agent_runtime === 'sandbox'` through `runStreamLogic` (keyed by `conversationId`). Its LangGraph `EventSource` path renders Max's own thread. This surface must never branch on Max, LangGraph or conversation (see the section 2 grep gate).
- What the LangGraph path owns and the surface does not express generically (agent modes, billing context, scene attachments) stays in Max. It reaches the surface through generic props, the tool registry or `streamKey`. If the surface needs it, lift it to a generic seam here.

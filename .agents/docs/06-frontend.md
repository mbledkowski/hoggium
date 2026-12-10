# Frontend

Audience: AI coding agents that change the app UI.
This is the Hoggium fork of `posthog-foss`.
`ee/` does not exist.
`EE_AVAILABLE=False` in this repo.
Follow the root `AGENTS.md` and [.agents/code-style.md](../code-style.md).
This doc links those rules.
It does not restate them at length.

## Build system

| Concern          | Exact fact                                                      |
| ---------------- | --------------------------------------------------------------- |
| Production build | `frontend/build.mjs`, script `build:esbuild`                    |
| Full build       | `pnpm build` = `copy-scripts` + `build:esbuild`                 |
| Dev server       | Vite, script `start-vite`                                       |
| HTTP dev         | `start-http` = `clean` + `copy-scripts` + `build:esbuild --dev` |
| Entry file       | `frontend/src/index.tsx`                                        |
| Entry behavior   | Lazy-loads `scenes/App` and `bootApp`                           |
| Package name     | `@hoggium/frontend` in `frontend/package.json`                  |

Follow these rules:

- Do not replace esbuild with another bundler for the app.
- Do not add a second entry point.
- Run `pnpm --filter=@hoggium/frontend fix` before you finish work.
- Run `pnpm --filter=@hoggium/frontend typescript:check` once before you finish.
- Do not run the full typecheck after every edit.
- Use the editor or LSP while you edit.

Run these commands:

```sh
pnpm --filter=@hoggium/frontend fix
pnpm --filter=@hoggium/frontend typescript:check
pnpm --filter=@hoggium/frontend test
```

## Products bundle

Product code generates the app registry.
`build:products` reads product manifests.
It writes the generated registry.

| Input                                    | Output                                  |
| ---------------------------------------- | --------------------------------------- |
| `products/*/manifest.tsx` (90 manifests) | `frontend/src/products.tsx` (generated) |
| Same manifests                           | `__productScenes` and `products.json`   |

Follow these rules:

- 86 products have a `frontend/` tree.
- The remaining products are backend-only or manifest-only.
- Never edit `frontend/src/products.tsx` by hand.
- Run `pnpm build:products` after you change a manifest.
- `pnpm test` runs `build:products` first.
- Do not commit a stale generated registry.

Verify after a manifest change:

```sh
pnpm --filter=@hoggium/frontend build:products
pnpm --filter=@hoggium/frontend test
```

## Scene system

Scenes are the app routes.
A scene is a lazy component plus routing metadata.

| File                                   | Role                                         |
| -------------------------------------- | -------------------------------------------- |
| `frontend/src/scenes/scenes.ts`        | Scene definitions, `preloadedScenes`         |
| `frontend/src/scenes/appScenes.ts`     | App-level scene list                         |
| `frontend/src/scenes/urls.ts`          | URL helpers                                  |
| `frontend/src/scenes/sceneTypes.ts`    | `SceneExport`, `SceneConfig`, `Params` types |
| `frontend/src/scenes/prefetchScene.ts` | Scene prefetch helper                        |
| `frontend/src/scenes/App.tsx`          | Root app component                           |
| `frontend/src/scenes/bootApp.ts`       | App boot logic                               |

Follow these rules:

- Define each scene with a `SceneExport`.
- Load scenes lazily through kea-router.
- Use `prefetchScene` for scenes that a user will open next.
- Add scene actions to `ScenePanel` and to `SceneMenuBar`.
- Do not add an action to only one of those two surfaces.
- Create a `SceneMenuBar` if the scene has none.
- Read `frontend/src/layout/scenes/AGENTS.md` before you change scene actions.
- Use the skill `scene-menu-bar` for menubar work.

## Product placement rule

Product UI belongs in the product tree.
The app tree is legacy for product UI.

| Tree                          | Use                                                                |
| ----------------------------- | ------------------------------------------------------------------ |
| `products/<name>/frontend/`   | Default home for new product UI                                    |
| `frontend/src/scenes/<name>/` | App-level scenes only (`settings`, `onboarding`, `billing`, `max`) |

Follow these rules:

- About 18 products have UI in both trees.
- An existing folder in `frontend/src/scenes/` is not proof that new files belong there.
- Check the split before you create a file or directory under `scenes/`.
- Use the skill `placing-product-frontend-code` first.
- Run the split check script for the scene directory.

Run this check:

```sh
python3 .agents/skills/placing-product-frontend-code/scripts/scene_product_split.py <scene-dir>
```

The path matters for merge-queue lane assignment.
A change under `frontend/` serializes against other frontend PRs.

## Kea state

Kea logics hold business logic.
React hooks render state.
They do not own business logic.

| Artifact     | Location                                     |
| ------------ | -------------------------------------------- |
| Logic files  | `*Logic.ts` next to their scene or component |
| Kea init     | `frontend/src/initKea.ts`                    |
| Shared types | `frontend/src/types.ts`                      |

Follow these rules:

- Put actions, reducers, selectors, and listeners in the logic file.
- Put side effects in listeners.
- Use subscriptions for external systems.
- Do not move business logic into React hooks.
- Register new logics in `initKea` only when the logic needs global registration.
- Read the skill `writing-kea-logics` before you write a logic file.

### Kea typegen

All logic files use inline generated types.
A `MakeLogicType` block sits above each `kea()` call.
The block says "Generated by kea-typegen".

Follow this cadence:

| Action                    | Command                                               |
| ------------------------- | ----------------------------------------------------- |
| Dev server running        | Typegen runs automatically via `typegen:watch`        |
| One logic file, no server | `pnpm --filter=@hoggium/frontend typegen:file <path>` |
| Whole repo (rare)         | `pnpm --filter=@hoggium/frontend typegen:write`       |

Do not run `typegen:write` routinely.
It is a heavy whole-repo pass.
Agents may update the generated blocks.
Typegen reconciles them anyway.

### Kea disposables

Use `cache.disposables` for cleanup.
Do not store timers or listeners on the cache by hand.

Follow these rules:

- Register timers with `cache.disposables.add`.
- Register event listeners with `cache.disposables.add`.
- Dispose with `cache.disposables.dispose(key)`.
- Do not write `cache.foo = setInterval(...)` plus `beforeUnmount: clearInterval(cache.foo)`.
- The `kea-disposables` plugin auto-pauses background work when the tab hides.
- Read the skill `using-kea-disposables` before you add a timer or listener.

## Components

Use one component per file.
Use named exports only.
Do not create barrels.

Follow these rules:

- Name the file after its export.
- Give every symbol exactly one import path.
- Do not add a new `index.ts` barrel.
- Do not add a re-export shim.
- When you move a symbol, update every consumer in the same PR.
- Use real `<button>` or `<a>` for interactive elements.
- Never put `onClick` on a `<div>` or a Card.
- Loading, empty, and error are three different screens.
- Do not derive "empty" from data that has not resolved.
- Extract a shared component when call sites read as content, not markup.
- Keep new generics feature-local until a second feature needs them.
- Never import across `products/*`.
- Promote a shared component through `lib/components/`.
- Read the skill `writing-ui-components` before you create, move, split, or restructure a component.

### LemonUI is the default

Search before you build.
Reuse is the first rule.
`frontend/src/AGENTS.md` Rule 1 is binding.

| Look here first                | Contents                                       |
| ------------------------------ | ---------------------------------------------- |
| `frontend/src/lib/lemon-ui/`   | Main-app default, about 50 `Lemon*` components |
| `frontend/src/lib/ui/`         | Older shared pieces                            |
| `frontend/src/lib/components/` | App-specific shared pieces                     |

Use these components instead of hand-rolled markup:

| You need                       | Use                                      |
| ------------------------------ | ---------------------------------------- |
| Table                          | `LemonTable`                             |
| Status pill or count badge     | `LemonBadge`                             |
| Removable chip                 | `LemonSnack` or `LemonTag`               |
| Form field label               | `LemonLabel`                             |
| Dropdown menu of actions       | `LemonMenu` with a `LemonButton` trigger |
| Select or combobox             | `LemonSelect`, `LemonInputSelect`        |
| Card or panel                  | `LemonCard`                              |
| Modal or confirm dialog        | `LemonModal` / `LemonDialog`             |
| Select, combobox, autocomplete | `LemonSelect`, `LemonInputSelect`        |
| Date or time for a user        | `TZLabel` from `lib/components/TZLabel`  |

Do not build a new `lib/ui/DropdownMenu`.
Use `LemonMenu` instead.

### Quill rules

Quill is a gated redesign.
It is not the default UI.

| Path                       | UI library       |
| -------------------------- | ---------------- |
| Flag-off app UI            | LemonUI          |
| UI behind `today-rail-nav` | `@hoggium/quill` |

Follow these rules:

- Do not add quill to flag-off UI.
- Do not convert flag-off UI to quill in place.
- Do not mix LemonUI and quill inside one component.
- Read `frontend/src/design.md` before you build behind `today-rail-nav`.
- `design.md` wins over a quill package guide for UI behind that flag.
- A few flag-off files already import quill.
- Treat those files as exceptions.
- Do not copy them as a pattern.

For charts, use `useChartTheme`.
Read the import path below.

| Hook                              | File                               |
| --------------------------------- | ---------------------------------- |
| `useChartTheme`, `useChartConfig` | `frontend/src/lib/charts/hooks.ts` |

Read the skill `working-with-charts` before you change a chart.

## API types and functions

Django serializers are the source of truth.
TypeScript types are generated.
Never handwrite an API interface.

| Source                          | Generated output                             |
| ------------------------------- | -------------------------------------------- |
| Django serializers and viewsets | `frontend/src/generated/core/api.schemas.ts` |
| Same source                     | `frontend/src/generated/core/api.ts`         |
| Same source                     | `frontend/src/generated/core/api.zod.ts`     |
| Product serializers             | `products/*/frontend/generated/`             |

Follow these rules:

- Import types with the `Api` suffix, for example `UserAuthSessionApi`.
- Import request functions from `~/generated/core/api`.
- Import types from `~/generated/core/api.schemas`.
- Never edit generated files by hand.
- Change the serializer and rerun codegen instead.
- Do not write an `interface` that mirrors a backend serializer.
- Read the skill `adopting-generated-api-types` before you touch `lib/api`, `api.get<`, `api.create<`, or a handwritten API interface.
- `lib/api` is legacy.
- Migrate call sites to generated functions when you touch them.

Regenerate only when the backend contract changed:

```sh
hogli build:openapi
```

A pure `.tsx` or `.ts` change never needs `hogli build:openapi`.
Do not run it speculatively.

## Layer rule

A file may statically import only its own layer or a lower one.
Layers are ordered lowest first.

| Layer      | Holds                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------- |
| `kernel`   | Shared primitives: `lib/utils`, `lib/lemon-ui`, `lib/api`, `queries/schema/`, generated types |
| `shell`    | Rest of `lib/`, `layout/`, `models/`, top-level files of `frontend/src/` and `scenes/`        |
| `query`    | Rest of `queries/`                                                                            |
| `features` | Every scene folder and every product                                                          |

The source of truth is `frontend/bin/layers.mjs`.
A path that no rule names is a feature.

`hogli lint:frontend-layers` fails on a new upward import.
Fix a violation in one of these ways:

1. Move the imported code down to the layer of the importer, or lower.
2. Load it with a dynamic import (`lazyWithRetry()` or `retryImport(() => import(...))`).
3. Register it in a registry that the higher layer fills.

After you remove an upward import, run this command:

```sh
hogli lint:frontend-layers --prune-baseline
```

Never run `--update-baseline` to hide a new upward import.

## Narrow scene rule

A narrow scene is normal.
A phone layout is not a goal.
`frontend/src/AGENTS.md` Rule 6 is binding.

Facts:

- The nav sidebar takes about 215px.
- An open side panel takes about 512px more.
- Scene padding is 32px.
- A 1280px window with the side panel open leaves a scene about 520px wide.

Follow these rules:

- Break on the container, not the viewport.
- Do not use `md:`, `lg:`, or `xl:` for space that a docked panel controls.
- Use `@min-[48rem]/main-content:` for the main column.
- `layout/navigation-3000/Navigation.tsx` names `main-content` and `main-content-container`.
- A shared component declares its own container name.
- `lib/lemon-ui/LemonBanner/LemonBanner.tsx` is the pattern for a shared container.
- Nothing clips.
- Nothing scrolls sideways.
- Wrap rows of buttons, tags, or chips with `flex-wrap`.
- Truncate long strings.
- Stack side-by-side halves.
- Cut decoration before content.
- Do not build for mobile.
- Do not add phone-width layouts, touch-sized targets, or `sm:` variants.
- Render the surface at several widths before you finish.
- A story with a pinned container width snapshots the narrow case.

## Translation hazard

Do not leave a changing bare text node next to siblings.
`frontend/src/AGENTS.md` Rule 7 is binding.

Page-translation extensions replace each translated text node with a `<font>` element.
React then points at the original node.
This causes a crash on remove or insert.
It also causes silent staleness on text-only updates.

| Shape                                         | Verdict                                   |
| --------------------------------------------- | ----------------------------------------- |
| `<div>Computed {lastRefresh.fromNow()}</div>` | Hazard: two bare text nodes               |
| `<>{formatElapsed(seconds)}</>`               | Hazard: bare text node in parent children |
| `<span>{lastRefresh.fromNow()}</span>`        | Safe: sole child                          |

Fix a hazard in one of these ways:

- Wrap the changing part in its own element.
- Add `translate="no"` to the changing part.
- Do both.

Keep static labels translatable.
Scope `translate="no"` to the changing part.
Numbers, dates, and durations do not need translation.
A whole subtree of machine data opts out at its container.
`scenes/activity/live/LiveEventsFeed` is the exemplar.
`queries/nodes/InsightViz/ComputationTimeWithRefresh` and `scenes/experiments/MetricsView/new/ElapsedTime` are exemplars for the wrap fix.

## Double-submit guard

Do not submit a form twice.
Guard the submit action at the logic layer.

Follow these rules:

- Disable the submit control while a request is in flight.
- Ignore a second submit event in the listener.
- Reset the guard only after the request finishes or fails.
- Do not rely on button state alone.
- Keep the guard in kea, not in React local state.

## Feature flags in the frontend

| Artifact       | File                                                |
| -------------- | --------------------------------------------------- |
| Flag logic     | `frontend/src/lib/logic/featureFlagLogic.ts`        |
| Flag hook      | `frontend/src/lib/hooks/useFeatureFlag.ts`          |
| Flag constants | `frontend/src/lib/constants/` (see `constants.tsx`) |

Follow these rules:

- Read a flag with `useFeatureFlag`.
- Use `featureFlagLogic` for flag state.
- Define flag keys in backend constants.
- Do not hardcode a flag key string in a component when a constant exists.
- Do not add quill UI behind a flag other than `today-rail-nav` without approval.

## Toolbar

The toolbar has two forms.
Every change must touch both forms.

| Form              | Entry                                     | Build script              |
| ----------------- | ----------------------------------------- | ------------------------- |
| Floating          | `frontend/src/toolbar/floating/loader.ts` | `build:toolbar-floating`  |
| Browser extension | `frontend/src/toolbar/extension/`         | `build:toolbar-extension` |

| Fact             | Value                                             |
| ---------------- | ------------------------------------------------- |
| Shared config    | `frontend/toolbar-config.mjs`                     |
| Shared source    | `frontend/src/toolbar/`                           |
| Combined build   | `pnpm build:toolbar-all`                          |
| Floating output  | `dist/toolbar.js` loader plus `dist/toolbar/` app |
| Extension output | `dist/toolbar-extension/chrome/` plus a zip       |

The loader is a tiny classic script.
`posthog-js` injects it on customer pages.
The loader then imports the app.
The app is code-split ESM.
Lazily imported features load on demand.
The stylesheet lives at `dist/toolbar/toolbar-app.css`.
`ToolbarApp.tsx` fetches it into a shadow root.

Follow these rules:

- Build both forms for every toolbar change.
- Run `pnpm build:toolbar-all`, not one form alone.
- Keep the two forms in sync.
- Read the skill `building-the-toolbar` before you change the toolbar.
- Read `frontend/src/toolbar/extension/README.md` before you change the extension.
- A Sampo changeset bumps the extension version.
- The toolbar shares `lib/` code with the main app.
- Shared code must not pull app-only modules into the bundle.
- `frontend/toolbar-config.mjs` holds shims and denied patterns for that reason.
- Keep shims in sync when a logic `connect()` contract changes.
- A shim that misses a new value returns `undefined` silently.

Run these guards:

```sh
pnpm --filter=@hoggium/frontend check-toolbar-size
pnpm --filter=@hoggium/frontend check-toolbar-graph
pnpm --filter=@hoggium/frontend check-toolbar-csp-eval
```

## Testing

| Test kind  | Location              | Pattern         |
| ---------- | --------------------- | --------------- |
| Unit       | Colocated with source | `*.test.ts(x)`  |
| End-to-end | E2E tree only         | `*.spec.ts`     |
| Visual     | Storybook             | `*.stories.tsx` |

Follow these rules:

- Put one `describe` block per test file.
- Colocate unit tests with the code they test.
- Put Playwright tests only in the e2e tree.
- Put visual stories under `common/storybook/`.
- Read the skill `writing-tests` before you add a test.
- Read the skill `playwright-test` before you add a Playwright test.
- Read the skill `working-with-storybook` before you add or fix a story.

Run tests with a filter:

```sh
pnpm --filter=@hoggium/frontend test
pnpm --filter=@hoggium/frontend jest <path-to-test>
```

The `test` script runs `build:products` first.
It shards by `SHARD_IDX` and `SHARD_TOTAL`.

## Commands reference

| Task                         | Command                                               |
| ---------------------------- | ----------------------------------------------------- |
| Fix lint and format          | `pnpm --filter=@hoggium/frontend fix`                 |
| Typecheck (once before done) | `pnpm --filter=@hoggium/frontend typescript:check`    |
| Tests                        | `pnpm --filter=@hoggium/frontend test`                |
| Build products registry      | `pnpm --filter=@hoggium/frontend build:products`      |
| Regenerate API types         | `hogli build:openapi` (serializer changed only)       |
| Check frontend layers        | `hogli lint:frontend-layers`                          |
| Build toolbar (both forms)   | `pnpm --filter=@hoggium/frontend build:toolbar-all`   |
| Typegen one logic file       | `pnpm --filter=@hoggium/frontend typegen:file <path>` |

## Recipe: add a product scene end to end

Follow these steps in order.

1. Read the skill `placing-product-frontend-code`.
2. Run the split check for the scene directory.
3. Create the UI under `products/<name>/frontend/`.
4. Declare the scene in `products/<name>/manifest.tsx` (`scenes`, `routes`, `urls`).
5. Create the scene component as one file with a named export.
6. Use LemonUI components.
   Do not use quill outside the `today-rail-nav` path.
7. Create `*Logic.ts` with actions, reducers, selectors, and listeners.
8. Use `cache.disposables` for every timer or listener.
9. Add scene actions to both `ScenePanel` and `SceneMenuBar`.
10. Use generated `Api` types and generated API functions.
    Do not handwrite an interface.
11. Do not import upward across layers.
12. Use container queries for narrow scenes.
    Wrap every changing text node.
13. Add a colocated `*.test.tsx` file.
    Use one `describe` block.
14. Run `pnpm --filter=@hoggium/frontend build:products`.
15. Run `pnpm --filter=@hoggium/frontend fix`.
16. Run `pnpm --filter=@hoggium/frontend typescript:check`.
17. Run `pnpm --filter=@hoggium/frontend test`.
18. Run `hogli lint:frontend-layers`.
19. Change the toolbar only when the scene needs toolbar support.
    If you change it, build both forms.

## Related docs

- [backend core](02-backend-core.md)
- [products and isolation](03-products-and-isolation.md)
- [API scopes and codegen](04-api-scopes-and-codegen.md)
- [dev environment and hogli](10-dev-environment-and-hogli.md)
- [testing, CI, and verification](11-testing-ci-and-verification.md)
- [../architecture.md](../architecture.md)
- [../code-style.md](../code-style.md)

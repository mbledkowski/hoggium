# Frontend agent guide (`frontend/src`)

Applies to any change under `frontend/src`. This is a discovery and cadence guide. Root `AGENTS.md`, [`.agents/code-style.md`](../../.agents/code-style.md), and quill package guides remain authoritative, except [`design.md`](./design.md) wins over a quill package guide for UI behind `today-rail-nav`.

Before you build or edit any UI, or when a task asks to simplify or redesign one, read [`platform-ux.md`](./platform-ux.md). It decides what a surface shows and when (progressive disclosure first), on LemonUI and quill alike. Only the platform UX team changes the nav rail.

## Rule 1 — Reuse before you create

Before building any UI element, search for an existing one. Reuse keeps the product on-brand (tokens, density, interaction patterns).

Look in order:

1. `frontend/src/lib/lemon-ui/` - main-app default (`Lemon*` components). Grep here first.
2. `frontend/src/lib/ui/` and `frontend/src/lib/components/` - older/app-specific shared pieces.

The `today-rail-nav` feature flag gates a redesign on `@hoggium/quill`, built behind the flag. UI on that flag path uses quill and follows [`design.md`](./design.md); read it before building there. Flag-off UI stays on LemonUI: do not add quill to it or convert it in place. A few files outside the flag already import quill; treat them as exceptions, not a pattern.

For `@hoggium/quill-charts` in main app/product frontends, use `useChartTheme` from [`lib/charts/hooks`](./lib/charts/hooks.ts) (prefer `useChartConfig` for memoized config).

Common reinventions:

| Build this                | Use instead                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `<table>`                 | `LemonTable` (sorting, pagination, loading, empty states)                               |
| status pill / count badge | `LemonBadge`                                                                            |
| small removable chip      | `LemonSnack` or `LemonTag`                                                              |
| form field label          | `LemonLabel`                                                                            |
| action dropdown           | `LemonMenu` with a `LemonButton` trigger                                                |
| select / combobox         | `LemonSelect`, `LemonInputSelect`                                                       |
| card / panel              | `LemonCard`                                                                             |
| modal / confirm           | `LemonModal` / `LemonDialog`                                                            |
| date/time shown to a user | `TZLabel` (`lib/components/TZLabel`), not `dayjs().fromNow()`/`.format()`, in quill too |

If nothing fits, propose extending an existing component before adding one. If you build custom, use system tokens/primitives only, match surrounding density/flatness, and avoid generic AI look (purple/blue gradients, glassmorphism, gradient text, icon-tile card grids, decorative motion). Full catalog: `/writing-ui-components`.

For patterns, read 2-3 comparable scenes and model compliant ones. Conventions outrank precedent; compliant precedent outranks invention.

> LemonUI vs quill: [`.agents/code-style.md`](../../.agents/code-style.md) ("Frontend"). Where quill applies (MCP app, desktop app, `today-rail-nav` UI), [`design.md`](./design.md) and `packages/quill/packages/primitives/AGENTS.md` cover component choice/spacing. Do not mix the two libraries inside one component.

## Rule 2 — A product's UI goes in `products/<name>/frontend/`

`frontend/src/scenes/<name>/` is not the default home for product UI, and an existing folder there is not proof new files belong there. App-level scenes (`settings`, `onboarding`, `billing`, `max`) legitimately live here.

Before adding a file under `scenes/`, run:

```sh
python3 .agents/skills/placing-product-frontend-code/scripts/scene_product_split.py <scene-dir>
```

Use `/placing-product-frontend-code` for the decision table. The path drives merge-queue lane assignment.

## Rule 3 — Don't handwrite API types; use the generated ones

Django serializers are the source of truth. `hogli build:openapi` generates TypeScript types (suffix `Api`) and API functions. Never write an interface that mirrors a backend serializer.

- Types: `import type { UserAuthSessionApi } from '~/generated/core/api.schemas'`
- Request functions: `import { getExportsContentRetrieveUrl } from '~/generated/core/api'`
- Generated output: `frontend/src/generated/core/` and `products/*/frontend/generated/` - never edit by hand. Change the serializer and rerun.

When touching `lib/api`, `api.get<`, `api.create<`, or handwritten API interfaces, invoke `/adopting-generated-api-types` first.

## Rule 4 — Business logic in kea, not React hooks

Covered by [`.agents/code-style.md`](../../.agents/code-style.md) ("Frontend"). If a scene/component has a `*Logic.ts`, actions/reducers/selectors/listeners belong there. See `/writing-kea-logics` and `/using-kea-disposables`.

## Rule 5 — Structure and abstraction

Full doctrine: `/writing-ui-components`. Load it before creating/moving/splitting/restructuring a component or frontend file, extracting a shared component, or renaming frontend symbols.

- One component per file, named after its export; named exports only. One import path per symbol - no re-export shims, no new `index.ts` barrels. Moving a symbol means updating every consumer in the same PR.
- Extract a shared component when call sites read as content, not markup - at three occurrences, or two in one feature with a third clearly coming. If a generic needs a boolean to switch off half its behavior for one caller, leave the duplication. Keep new generics feature-local until a second feature needs them (promote via `lib/components/`; never import across `products/*`).
- Interactive elements are real `<button>`/`<a>` (what `LemonButton`/quill triggers render). Never `onClick` on a `<div>`/Card.
- Loading, empty, and error are three different screens. Never derive "empty" from unresolved data - branch on loading/unknown first.
- Renames sweep code symbols completely; wire strings stay frozen. Event names, property names/values, flag keys, `data-attr` values, storage keys, and URL paths are API - pin them with a comment instead of renaming.

## Rule 6 — A narrow scene is normal; a phone is not

Scene width is not window width (sidebar ~215px + side panel ~512px + padding 32px can leave ~520px in a 1280px window).

- Break on container queries, not viewport `md:`/`lg:`/`xl:`. Use `@min-[48rem]/main-content:` for the main column (`layout/navigation-3000/Navigation.tsx` names `main-content`/`main-content-container`). Shared components declare their own container (`lib/lemon-ui/LemonBanner/LemonBanner.tsx`).
- Nothing clips or scrolls sideways: wrap button/tag/chip rows, truncate long strings, stack halves.
- Cut decoration before content at narrow widths.
- Do not build for mobile (no phone layouts, touch-sized targets, `sm:` phone variants).
- Render at a few widths; a pinned-width story snapshots the narrow case.

## Rule 7 — Don't leave a changing bare text node next to siblings

Page-translation extensions replace translated text nodes with `<font>`. React then crashes on remove/insert (`NotFoundError: removeChild`, [react#11538](https://github.com/facebook/react/issues/11538)) or silently freezes text updates. Hazard: a bare text node with siblings.

```tsx
<div>Computed {lastRefresh.fromNow()}</div>          {/* hazard */}
<>{formatElapsed(seconds)}</>                        {/* hazard */}
<span>{lastRefresh.fromNow()}</span>                 {/* safe: sole child */}
```

Fix: wrap the changing part in its own element and/or mark it `translate="no"` (scope to changing part; keep static labels translatable). For a whole machine-data subtree, opt out at container. Exemplars: `queries/nodes/InsightViz/ComputationTimeWithRefresh`, `scenes/experiments/MetricsView/new/ElapsedTime`, `scenes/activity/live/LiveEventsFeed`.

## Rule 8 — A file statically imports only its own layer or a lower one

Layers, lowest first: `kernel` (`lib/utils`, `lib/lemon-ui`, `lib/api`, `queries/schema/`, generated types), `shell` (rest of `lib/`, `layout/`, `models/`, top-level `frontend/src/` and `scenes/`), `query` (rest of `queries/`), `features` (every scene folder and product).

[`frontend/bin/layers.mjs`](../bin/layers.mjs) is the source of truth for mapping. `hogli lint:frontend-layers` fails on a new upward import. Fix by moving code down, using `lazyWithRetry()`/`retryImport(() => import(...))`, or registering in a registry the higher layer fills. After removing an upward import, run `hogli lint:frontend-layers --prune-baseline`. Never run `--update-baseline` to hide a new upward import.

## Typecheck and typegen cadence

- TypeScript check: `pnpm --filter=@hoggium/frontend typescript:check` (whole app; memory-constrained runs are slower or may refuse). Rely on editor/LSP while editing; run the full check once before calling work done.
- kea typegen: regenerates via `typegen:watch` with the dev server (`./bin/start` / `hogli start`). For one logic without the server, use `pnpm --filter=@hoggium/frontend typegen:file <path>`. Do not run full `typegen:write` routinely. Logic files use inline generated `MakeLogicType` blocks above `kea()` (marked "Generated by kea-typegen"); typegen reconciles them.
- `hogli build:openapi`: only when you changed a backend serializer/viewset. Never for a pure `.tsx`/`.ts` change.

## Lint and format

Run `pnpm --filter=@hoggium/frontend fix` before finishing (safe Oxlint fixes + Oxfmt). `format` runs Oxfmt only; `lint` and `format:check` verify only. Config: root `.oxlintrc.json`.

## Adding actions to a scene

A button/toggle/action added to a scene's `ScenePanel` must also go in that scene's `SceneMenuBar` (create one if missing). See [`layout/scenes/AGENTS.md`](./layout/scenes/AGENTS.md) and `/scene-menu-bar`.

## Deeper references

- [`.agents/code-style.md`](../../.agents/code-style.md), [`.agents/architecture.md`](../../.agents/architecture.md)
- `layout/scenes/AGENTS.md` (scene action surfaces)
- `packages/quill/packages/primitives/AGENTS.md`
- `/working-with-charts`
- `docs/published/handbook/engineering/conventions/frontend-coding.md`
- Skills: `/writing-ui-components`, `/placing-product-frontend-code`, `/adopting-generated-api-types`, `/writing-kea-logics`, `/using-kea-disposables`, `/writing-tests`, `/working-with-charts`

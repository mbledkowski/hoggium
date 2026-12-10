---
name: placing-product-frontend-code
description: >
  Decide which tree a frontend file belongs in — `products/<name>/frontend/` or
  `frontend/src/scenes/<name>/` — and explain why the boundary is real rather than stylistic.
  Use when adding a new scene, component, or logic file for a product; when creating a new
  directory under `frontend/src/scenes/`; when a product has UI in both trees and you need to
  know which side to extend; or when moving a scene into its product. Covers the merge-queue
  lane cost of the split, the measurement showing a dependency graph cannot substitute for the
  path signal, and a report script that shows how far each product's move has gone.
---

# Placing product frontend code

**A product's UI belongs in `products/<name>/frontend/`, not `frontend/src/scenes/<name>/`.**

About 18 products still have UI in both trees, so "there's already a folder in `scenes/`" is not evidence that a new file belongs there. Check before you add.

```sh
# Where does one directory stand?
python3 .agents/skills/placing-product-frontend-code/scripts/scene_product_split.py data-warehouse

# Every scene dir with a product counterpart, most migrated first
python3 .agents/skills/placing-product-frontend-code/scripts/scene_product_split.py
```

The script is advisory and read-only — no baseline, no exit code to satisfy. It counts hand-written `.ts`/`.tsx` on each side, skipping `generated/` (orval writes those, so they are not migration progress).

## Deciding where a file goes

| Situation                                                                             | Where it goes                                                                                                      |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `products/<name>/frontend/` holds as much or more than `scenes/<name>/`               | `products/<name>/frontend/` — the scenes copy is a remnant                                                         |
| The move is under way but early                                                       | `products/<name>/frontend/`, and move the files the new code touches if that is cheap                              |
| `products/<name>/` exists, no `scenes/<name>/` yet                                    | `products/<name>/frontend/` — never create the scenes directory                                                    |
| No product directory at all, and the feature is product-shaped                        | Bootstrap the product: `bin/hogli product:bootstrap <name>`, see [products/README.md](../../../products/README.md) |
| App-level scene — `settings`, `onboarding`, `billing`, `max`, `error-tracking` shells | `frontend/src/scenes/` is correct; these have nowhere else to go                                                   |

The last row is the reason this is a skill and not a lint rule: deciding whether a new directory is a product or an app-level scene is a judgment call, and a check script that guesses gets it wrong on `onboarding` and `settings`.

Migrating an existing scene wholesale is welcome and is the point of the convention. Expect that PR to report every merge-queue target once, because scenes register in `products/<name>/manifest.tsx` — a one-time cost per migration.

## Why the directory is a real boundary

Product UI code belongs with the product that owns it: a change confined to `products/<name>/frontend/` stays reviewable by that product's owners and does not touch shared `frontend/` modules every other product imports. Shared code under `frontend/src` is used by many products, so a change there has a larger blast radius and needs correspondingly more review.

## Related

- [products/README.md](../../../products/README.md) — product layout and setup
- [products/architecture.md](../../../products/architecture.md) — DTOs, facades, isolated testing
- [frontend/src/AGENTS.md](../../../frontend/src/AGENTS.md) — the rest of the frontend guide

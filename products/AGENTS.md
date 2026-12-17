# Products

Read `products/README.md` when you build or restructure a product.
Read `products/architecture.md` when a change crosses a product boundary (wiring couplings, watched models).

- New product: run `hogli product:bootstrap <name>`. Do not hand-roll the directory. The scaffold starts isolated and passes the Hoglint Isolated level.
- A product is isolated when `hoglint.ledger` has a `level:isolated <product>` line. Check it before you change a product.
- Isolated product: external code (core, other products) may import only `backend/facade/`.
  - `facade/api.py` holds data capabilities. Capability submodules (`queries.py`, `tasks.py`, `temporal.py`, ...) hold wiring that core registers or dispatches on.
  - Wiring submodules may re-export only classes that implement a core-owned base (`QueryRunner`, `MaxTool`, Temporal defns, `@shared_task`) and live in the product's wiring locations (`backend/hogql_queries/`, `backend/max_tools.py`, `backend/temporal/`, `backend/tasks/`).
  - Data and error types go in `facade/contracts.py`.
  - Django models never cross the boundary. The watched-models allowance is the only exception, and `hoglint.ledger` holds those as debt.
  - `hoglint watched --level isolated` prints the files CI watches. A change that drops the product below the level needs a person.
- Not-isolated product: Hoglint still blocks new boundary findings. Old findings are debt in `hoglint.ledger`. Use existing facades when they exist.
- Reach across a boundary through the target product's facade. To extend what is reachable, add a function to a facade module or a re-export to its wiring submodule.
- `public-surface`, `model-crossings` and `get-model` findings only report to the owning team. Every other rule blocks.
- Never edit `hoglint.ledger` or `hoglint.exceptions.toml` to pass a check. A person decides those.
- Run `hoglint check`. Hoglint judges tests like production code: a test may import any facade, not internals.
